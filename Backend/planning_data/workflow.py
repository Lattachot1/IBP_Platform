"""Product identities, effective ship-to rules and versioned active-order snapshots."""
import csv
import json
from collections import defaultdict
from contextlib import contextmanager
from copy import deepcopy
from datetime import date, datetime, timezone
from functools import lru_cache
from threading import RLock
from typing import Annotated

from pydantic import AwareDatetime, AliasChoices, BaseModel, ConfigDict, Field, StringConstraints

import database
from planning_data.records import OrderedTons, SalesOrder, ShipTo, OrderNumber, StockAdjustment, StockSnapshot, StockRow
from planning_data.sql import WriteRejected, connection

Code = Annotated[str, StringConstraints(strip_whitespace=True, to_upper=True, min_length=1,
                                       max_length=40, pattern=r"^[A-Za-z0-9._-]+$")]
CodeSpec = Annotated[str, StringConstraints(strip_whitespace=True, to_upper=True, min_length=1,
                                           max_length=40, pattern=r"^[A-Za-z0-9._-]+(,[A-Za-z0-9._-]+)*$")]


class FeedModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class CodeList(FeedModel):
    codes: list[CodeSpec] = Field(min_length=1)


class DemandDraft(FeedModel):
    months: dict[date, dict[str, Annotated[float, Field(ge=0, allow_inf_nan=False)]]]
    versions: dict[date, int]


class Mapping(FeedModel):
    ship_to: ShipTo
    customer: str = Field(default="", max_length=100)
    material: Code
    code: CodeSpec
    effective_from: date | None = Field(default=None, exclude=True)


class OrderLine(FeedModel):
    model_config = ConfigDict(coerce_numbers_to_str=True, extra="ignore")
    order_no: OrderNumber = Field(validation_alias=AliasChoices("order_no", "Sales Order"))
    ship_to: ShipTo = Field(validation_alias=AliasChoices("ship_to", "Ship-to Code"))
    material: Code = Field(validation_alias=AliasChoices("material", "Material"))
    tons: OrderedTons = Field(validation_alias=AliasChoices("tons", "Order Qty_TON"))
    loading_date: date = Field(validation_alias=AliasChoices("loading_date", "LoadingDate"))


class OrderSnapshot(FeedModel):
    source_updated_at: AwareDatetime
    orders: list[OrderLine]


class StockLine(FeedModel):
    material_no: Code
    on_hand_tons: float = Field(ge=0, le=1_000_000, allow_inf_nan=False)


class StockFeed(FeedModel):
    snapshot_date: date
    source_updated_at: AwareDatetime
    rows: list[StockLine]


def stock_at(data, legacy, on=None):
    overrides = data.get("stock_adjustments", {})
    adjustments = [row for row in legacy.adjustments if row.material_no not in overrides]
    adjustments.extend(StockAdjustment.model_validate(row) for row in overrides.values())
    eligible = [day for day in data.get("stock", {}) if on is None or day <= on.isoformat()]
    if not eligible:
        return legacy.model_copy(update={"adjustments": adjustments})
    feed = StockFeed.model_validate(data["stock"][max(eligible)])
    if legacy.snapshot_date and legacy.snapshot_date > feed.snapshot_date:
        return legacy.model_copy(update={"adjustments": adjustments})
    return StockSnapshot(snapshot_date=feed.snapshot_date, loaded_at=feed.source_updated_at,
                         loaded_by=data.get("stock_sources", {}).get(max(eligible), "ZMMR021"), adjustments=adjustments,
                         rows=[StockRow(**r.model_dump()) for r in feed.rows])


_lock = RLock()
_memory = {}


@contextmanager
def state(write=False, passthrough=()):
    with transaction(write, passthrough) as (data, _):
        yield data


@contextmanager
def transaction(write=False, passthrough=()):
    """Rollback on validation failure, serialize concurrent feed and planner edits."""
    if database.is_configured():
        with connection(passthrough=passthrough) as conn, conn.cursor() as cur:
            lock = " WITH (UPDLOCK, HOLDLOCK)" if write else ""
            cur.execute("SELECT Payload FROM dbo.PlanningWorkflow" + lock + " WHERE Id=1")
            data = json.loads(cur.fetchone()[0])
            cur.execute("SELECT ProductNo, Codes FROM dbo.ProductCodeLists")
            stored_codes = {key: json.loads(raw) for key, raw in cur.fetchall()}
            data["codes"] = {**data.get("codes", {}), **stored_codes}
            yield data, conn
            if write:
                for key, codes in data.pop("codes").items():
                    if stored_codes.get(key) == codes:
                        continue
                    if key in stored_codes:
                        cur.execute("UPDATE dbo.ProductCodeLists SET Codes=%s WHERE ProductNo=%s", (json.dumps(codes), key))
                    else:
                        cur.execute("INSERT INTO dbo.ProductCodeLists (ProductNo, Codes) VALUES (%s,%s)", (key, json.dumps(codes)))
                cur.execute("UPDATE dbo.PlanningWorkflow SET Payload=%s WHERE Id=1", (json.dumps(data),))
                conn.commit()
    else:
        with _lock:
            data = deepcopy(_memory)
            yield data, None
            if write:
                _memory.clear()
                _memory.update(data)


@lru_cache(maxsize=1)
def workbook_families():
    from forecasting.data import DATA_DIR
    from planning_data.market_aliases import CATALOG_FILE, combined_key
    path = DATA_DIR / CATALOG_FILE
    groups = defaultdict(list)
    if path.is_file():
        with path.open(encoding="utf-8-sig", newline="") as fh:
            for row in csv.DictReader(fh):
                if row["record_decision"].strip() == "use":
                    groups[row["effective_product_group"], row["product_raw"].strip()].append(combined_key(row["code_spec"]))
    return tuple(tuple(dict.fromkeys(keys)) for keys in groups.values() if len(set(keys)) > 1)


class Catalog:
    def __init__(self, products, overrides):
        self.by_key = {p.material_no: p for p in products}
        self.codes = {}
        self.owner = {}
        # Legacy combined keys explicitly identify the member rows retained for stock/history.
        for key in self.by_key:
            if "," in key and "-" in key:
                base, specs = key.split("-", 1)
                self.codes[key] = [base + "-" + suffix for suffix in specs.split(",")]
        members = {code for codes in self.codes.values() for code in codes}
        self.codes.update({key: [key] for key in self.by_key if key not in members and key not in self.codes})
        self.legacy_codes = dict(self.codes)
        for family in workbook_families():
            keys = [key for key in family if key in self.codes]
            if len(keys) < 2:
                continue
            parent = min(keys, key=lambda key: ("," not in key, key))
            self.codes[parent] = list(dict.fromkeys(c for key in keys for c in self.codes[key]))
            for key in keys:
                if key != parent:
                    del self.codes[key]
        claimed = {c for key, codes in overrides.items() if key in self.by_key for c in codes}
        for key in list(self.codes):
            if key not in overrides:
                remaining = [c for c in self.codes[key] if c not in claimed]
                if remaining:
                    self.codes[key] = remaining
                else:
                    del self.codes[key]
        self.codes.update({key: codes for key, codes in overrides.items() if key in self.by_key})
        for key, codes in self.codes.items():
            for code in codes:
                if code in self.owner:
                    raise WriteRejected(f"{code} belongs to more than one product")
                self.owner[code] = key

    def product_key(self, code):
        if code in self.owner:
            return self.owner[code]
        if code in self.codes:
            return code
        if "," in code and "-" in code:
            keys = {self.owner.get(member) for member in expand_code_specs([code])}
            if len(keys) == 1:
                return keys.pop()

    def logical_orders(self, orders):
        return [o.model_copy(update={"material_no": self.product_key(o.material_no) or o.material_no}) for o in orders]

    def product_stock(self, snapshot, overrides):
        imported = {row.material_no: row.on_hand_tons for row in snapshot.rows}
        totals = defaultdict(float)
        legacy_adjustments = defaultdict(list)
        for code, tons in imported.items():
            key = self.product_key(code)
            if key:
                totals[key] += tons
        for adjustment in snapshot.adjustments:
            key = self.product_key(adjustment.material_no)
            if key:
                legacy_adjustments[key].append(adjustment)
        adjustments = []
        for key in self.codes:
            if key in overrides:
                if overrides[key] is not None:
                    adjustments.append(StockAdjustment.model_validate(overrides[key]))
                continue
            previous = legacy_adjustments[key]
            if not previous:
                continue
            canonical = next((row for row in previous if row.material_no == key), None)
            if canonical:
                adjustments.append(canonical)
            else:
                tons = totals.get(key, 0) + sum(row.adjust_tons - imported.get(row.material_no, 0) for row in previous)
                adjustments.append(StockAdjustment(material_no=key, adjust_tons=round(tons, 3)))
        return snapshot.model_copy(update={
            "rows": [StockRow(material_no=key, on_hand_tons=round(tons, 3)) for key, tons in totals.items()],
            "adjustments": adjustments,
        })

    def logical_lots(self, lots):
        return [lot.model_copy(update={"material_no": self.product_key(lot.material_no) or lot.material_no}) for lot in lots]


def initialize_code_lists():
    from planning_data import products
    if database.is_configured():
        with state(write=True) as data:
            catalog = Catalog(products.get_store().list(), data["codes"])
            data["codes"].update(catalog.codes)


def assign_codes(data, catalog, key, codes):
    if key not in catalog.codes or len(codes) != len(set(codes)):
        raise WriteRejected("Choose a product and enter unique full codes")
    for code in codes:
        if catalog.owner.get(code, key) != key or (code in catalog.codes and code != key):
            raise WriteRejected(f"{code} already belongs to another product")
    used = {r["code"] for r in data.get("mappings", [])}
    used.update(r["material"] for r in data.get("snapshot", {}).get("orders", []))
    used.update(r["material_no"] for snap in data.get("stock", {}).values() for r in snap["rows"])
    used.update(data.get("stock_adjustments", {}))
    used.update(catalog.by_key)
    if (set(catalog.codes[key]) - set(codes)) & used:
        raise WriteRejected("A material with stored records or a ship-to mapping must keep its code")
    data.setdefault("codes", {})[key] = codes


def expand_code_specs(specs):
    codes = []
    for spec in specs:
        if "," in spec:
            base, sep, suffixes = spec.partition("-")
            if not sep or not suffixes or suffixes.startswith(","):
                raise WriteRejected("Combined CodeSpec must include the base material and its specs")
            codes.extend(f"{base}-{suffix}" for suffix in suffixes.split(","))
        else:
            codes.append(spec)
    if len(specs) != len(set(specs)):
        raise WriteRejected("Each CodeSpec may only appear once in a product")
    return list(dict.fromkeys(codes))


def assign_code_specs(data, catalog, key, specs):
    assign_codes(data, catalog, key, expand_code_specs(specs))
    data.setdefault("code_specs", {})[key] = specs


def assign_mapping(data, catalog, rule):
    if catalog.product_key(rule.code) is None or rule.code.split("-")[0] != rule.material:
        raise WriteRejected("Select a registered code for this material")
    row = rule.model_dump(mode="json")
    rules = data.setdefault("mappings", [])
    rules[:] = [r for r in rules if mapping_key(r) != mapping_key(row)] + [row]


def mapping_key(rule):
    return rule["material"], rule["ship_to"]


def current_mappings(data):
    """Keep the initial Spec of rules imported under the old revision model."""
    by_key = {}
    for row in sorted(data.get("mappings", []), key=lambda r: r.get("effective_from") or ""):
        by_key.setdefault(mapping_key(row), {k: row[k] for k in ("material", "ship_to", "customer", "code")})
    return by_key


def accept_snapshot(data, snapshot):
    previous = data.get("snapshot")
    if previous:
        stamp = datetime.fromisoformat(previous["source_updated_at"].replace("Z", "+00:00"))
        if snapshot.source_updated_at < stamp:
            raise WriteRejected("A newer order snapshot has already arrived")
        if snapshot.source_updated_at == stamp:
            if snapshot.model_dump(mode="json")["orders"] != previous["orders"]:
                raise WriteRejected("This snapshot version already has different orders")
            return
    data["snapshot"] = snapshot.model_dump(mode="json")


def resolve(data, catalog, legacy):
    snapshot = data.get("snapshot")
    orders, unresolved = [], []
    rules = current_mappings(data)
    if snapshot is None:
        raw = legacy
    else:
        counts = defaultdict(int)
        raw = []
        for row in snapshot["orders"]:
            counts[row["order_no"]] += 1
            raw.append(SalesOrder(order_no=row["order_no"], item_no=counts[row["order_no"]],
                                  material_no=row["material"], tons=row["tons"], shipped_tons=0,
                                  due_date=row["loading_date"], ship_to=row["ship_to"], status="open"))
    for order in raw:
        material = order.material_no
        base = material.split("-")[0]
        rule = rules.get((base, order.ship_to))
        if (material == base and (snapshot is not None or rule)) or catalog.product_key(material) is None:
            if rule and (material == base or rule["code"] in catalog.legacy_codes.get(material, [])):
                material = rule["code"]
            elif snapshot is not None or order.status == "open":
                unresolved.append(order)
                continue
        orders.append(order.model_copy(update={"material_no": material, "source_material_no": order.material_no}))
    return orders, unresolved


def read_inputs():
    from planning_data import products, store
    with state() as data:
        catalog = Catalog(products.get_store().list(), data.get("codes", {}))
        legacy = [] if "snapshot" in data else store.get_store().sales_orders()
        orders, missing = resolve(data, catalog, legacy)
    return data, catalog, orders, missing


def ordered_by_month(st, groups, first, after):
    from planning_data import products
    with state() as data:
        if "snapshot" not in data:
            return st.ordered_tons_by_month(groups, first, after)
        catalog = Catalog(products.get_store().list(), data.get("codes", {}))
        orders, missing = resolve(data, catalog, [])
        if missing:
            raise WriteRejected("Complete the order mappings in Planning Data first")
        totals = defaultdict(float)
        for order in orders:
            group = catalog.by_key[catalog.product_key(order.material_no)].group_code
            if group in groups and first <= order.due_date < after:
                totals[group, order.due_date.replace(day=1)] += order.tons
        return totals


def write_workbook_stock(parsed, loaded_by, dry_run):
    from planning_data.store import WriteResult
    key = parsed.snapshot_date.isoformat()
    with state(write=not dry_run) as data:
        old = data.get("stock", {}).get(key)
        if old and key not in data.get("stock_sources", {}):
            raise WriteRejected("A pipeline snapshot already exists for this stock date")
        if not dry_run:
            data.setdefault("stock", {})[key] = StockFeed(
                snapshot_date=parsed.snapshot_date, source_updated_at=datetime.now(timezone.utc),
                rows=[StockLine(**r.model_dump()) for r in parsed.records],
            ).model_dump(mode="json")
            data.setdefault("stock_sources", {})[key] = loaded_by
    return WriteResult(inserted=len(parsed.records), replaced=len(old["rows"]) if old else 0)

