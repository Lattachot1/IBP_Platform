"""The client's own workbooks in DemandModel/ (never in git) as planning data.

Files, as the client sends them:
- Master_Product_TSL.xlsx  'Product Master': the products and their SAP
                           material-market codes; 'Customer Spec': which
                           market spec a ship-to buys of a material
- SQL_IBP.xlsx             the SAP reports: stock per batch (ZMMR021, KG)
                           and sales orders (ZSDR001, tons)
- Product Status*.xlsx     'Sale forecast' (planning_data.sale_forecast)

How the rows become planning records:
- A product is a material and its market ('400003-HM'). A combined spec
  ('-ST,WS') is one product, and a longer spec ('-MI-CH') folds into its
  market ('-MI'), because stock is only kept per market.
- Stock is the Unrestricted quantity of the latest report date.
- A batch in quality inspection is a QC lot: produced on the date in its
  batch number, released planning.qc_days later and never before the day
  after the report (it was still in QC on that day).
- Order lines carry no status and no item number. A line that loads after
  the stock date is open, an earlier one has shipped (the rule of the
  client's own workbook). Identical copies of a line are dropped, and items
  are numbered in a fixed order so a re-import finds the same item again.
Every row that is left out is counted in the report (LeftOut), never
dropped silently.

Without a database the memory stores start with these files when they are
there (IBP_SAMPLE_DATA=1 forces the fictitious sample data); with a database
POST /api/v1/client-files/import writes them.
"""

import logging
import os
import re
import threading
from contextlib import contextmanager
from dataclasses import asdict, dataclass, field
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Dict, Iterator, List, Optional, Sequence, Tuple, Union

from planning_data.imports import TON_UNITS
from planning_data.records import Forecast, QcLot, SalesOrder, StockRow

log = logging.getLogger("ibp.planning_data.client_files")

MASTER_FILE = "Master_Product_TSL.xlsx"
SAP_FILE = "SQL_IBP.xlsx"
STATUS_FILES = "Product Status*.xlsx"      # optional: without it there is no sale forecast
EDITOR = "client files"
NON_PRIME = "Z"                            # market code of non-prime material
HEADER_SCAN_ROWS = 10
MAX_EXAMPLES = 12

_BATCH_DATE = re.compile(r"^(\d)(\d{2})(\d{2})")


class ClientFileError(ValueError):
    """A workbook does not look like the file the client sends."""


@dataclass
class LeftOut:
    """Rows of a file that did not become planning data, and why."""

    area: str
    reason: str
    rows: int = 0
    tons: float = 0.0
    examples: List[str] = field(default_factory=list)


@dataclass
class ClientData:
    snapshot_date: date
    products: list                         # ProductCreate
    stock: List[StockRow]
    lots: List[QcLot]
    orders: List[SalesOrder]
    forecasts: List[Forecast]
    left_out: List[LeftOut]
    files: List[dict]                      # name and modified time of every file read

    def summary(self) -> dict:
        """What the files hold, for the API."""
        open_orders = [o for o in self.orders if o.status == "open"]
        return {
            "snapshot_date": self.snapshot_date.isoformat(),
            "files": self.files,
            "products": len(self.products),
            "stock_tons": round(sum(r.on_hand_tons for r in self.stock), 1),
            "qc_lots": len(self.lots),
            "qc_tons": round(sum(r.tons for r in self.lots), 1),
            "orders": len(self.orders),
            "open_orders": len(open_orders),
            "open_tons": round(sum(o.tons for o in open_orders), 1),
            "forecast_rows": len(self.forecasts),
            "left_out": [dict(asdict(item), tons=round(item.tons, 1)) for item in self.left_out],
        }


class _Ledger:
    """Collects the rows that are left out, one entry per area and reason."""

    def __init__(self):
        self._items: Dict[tuple, LeftOut] = {}
        self._by_example: Dict[tuple, Dict[str, float]] = {}

    def add(self, area: str, reason: str, tons: float = 0.0, example: str = "") -> None:
        key = (area, reason)
        item = self._items.setdefault(key, LeftOut(area, reason))
        item.rows += 1
        item.tons += tons
        if example:
            totals = self._by_example.setdefault(key, {})
            totals[example] = totals.get(example, 0.0) + tons

    def items(self) -> List[LeftOut]:
        for key, item in self._items.items():
            totals = self._by_example.get(key, {})
            item.examples = sorted(totals, key=lambda e: (-totals[e], e))[:MAX_EXAMPLES]
        return list(self._items.values())


# ----------------------------------------------------------------------------
# cells and sheets
# ----------------------------------------------------------------------------
def _text(value) -> str:
    """A cell as text: SAP codes come as text or as numbers, often padded."""
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    return "" if value is None else str(value).strip()


def _code(value) -> str:
    """A spec or product code in one spelling: no spaces, upper case."""
    return re.sub(r"\s+", "", _text(value)).upper()


def _number(value) -> float:
    return float(value) if isinstance(value, (int, float)) else 0.0


def _day(value) -> Optional[date]:
    if isinstance(value, datetime):
        return value.date()
    return value if isinstance(value, date) else None


def _rows(workbook, sheet_hint: str, columns: Sequence[Union[str, int]]) -> Iterator[tuple]:
    """The data rows of the sheet whose title contains `sheet_hint`, cut down
    to `columns`: a header name, or a position for a column without one."""
    sheet = next((s for s in workbook.worksheets if sheet_hint in s.title), None)
    if sheet is None:
        raise ClientFileError("no sheet with '%s' in its name" % sheet_hint)
    wanted = [c for c in columns if isinstance(c, str)]
    rows = sheet.iter_rows(values_only=True)
    index = None
    for _, cells in zip(range(HEADER_SCAN_ROWS), rows):
        names: Dict[str, int] = {}
        for i, cell in enumerate(cells):
            names.setdefault(_text(cell), i)
        if all(name in names for name in wanted):
            index = [c if isinstance(c, int) else names[c] for c in columns]
            break
    if index is None:
        raise ClientFileError("sheet '%s': no header row with the columns %s" % (sheet.title, ", ".join(wanted)))
    for cells in rows:
        if any(cell is not None for cell in cells):
            yield tuple(cells[i] if i < len(cells) else None for i in index)


# ----------------------------------------------------------------------------
# product master
# ----------------------------------------------------------------------------
@dataclass
class Master:
    products: list                         # ProductCreate
    aliases: Dict[str, str]                # spec as written or as SAP keeps it -> product code
    group_of_name: Dict[str, str]          # sale_forecast.segment_key(product name) -> plant group
    customer_product: Dict[str, str]       # 'material-shipto' -> product code

    def __post_init__(self):
        self.codes = {p.material_no for p in self.products}

    def product_of(self, code: str) -> Optional[str]:
        code = self.aliases.get(code, code)
        return code if code in self.codes else None


def _markets(spec: str) -> Tuple[str, List[str], bool]:
    """'400003-ST,WS' -> ('400003', ['ST', 'WS'], True); '400026-MI-CH' -> ('400026', ['MI'], False)."""
    material, _, rest = spec.partition("-")
    combined = "," in rest
    markets = [m for m in rest.split(",") if m] if combined else [rest.split("-")[0]]
    return material, markets, combined


def parse_master(workbook, groups: List[str], ledger: Optional[_Ledger] = None) -> Master:
    """'Product Master' and 'Customer Spec' -> products, code aliases, ship-to specs.

    The plant group is the one the product name starts with (BR360B is filed
    under BR150B in the sheet, BR150LGN under BR150L), else the sheet's own
    Product Group (BR150GN is made as BR150).
    """
    from planning_data.products import ProductCreate
    from planning_data.sale_forecast import group_of_segment, segment_key

    ledger = ledger or _Ledger()
    entries = []                           # (spec, name, group)
    group_of_name: Dict[str, str] = {}
    for sheet_group, name, *specs in _rows(workbook, "Product Master", [
            "Product Group", "Product", "CodeSpec1", "CodeSpec2", "CodeSpec3", "CodeSpec4"]):
        name = re.sub(r"\s+", " ", _text(name))
        if not name:
            continue
        group = group_of_segment(name, groups)
        if group is None and _code(sheet_group) in groups:
            group = _code(sheet_group)
        if group is None:
            ledger.add("Products", "product group is not in plant_config.yaml", example=name)
            continue
        group_of_name.setdefault(segment_key(name), group)
        entries += [(_code(spec), name, group) for spec in specs if "-" in _code(spec)]

    chosen: Dict[str, tuple] = {}          # product code -> (name, group)
    aliases: Dict[str, str] = {}
    for spec, name, group in entries:      # combined specs first: they cover their markets
        material, markets, combined = _markets(spec)
        if combined:
            chosen.setdefault(spec, (name, group))
            for market in markets:
                aliases.setdefault("%s-%s" % (material, market), spec)
    for spec, name, group in entries:
        material, markets, combined = _markets(spec)
        if combined:
            continue
        code = "%s-%s" % (material, markets[0])
        code = aliases.get(code, code)
        chosen.setdefault(code, (name, group))
        if spec != code:
            aliases.setdefault(spec, code)
    products = [ProductCreate(material_no=code, description=name[:100], group_code=group, updated_by=EDITOR)
                for code, (name, group) in chosen.items()]

    master = Master(products, aliases, group_of_name, {})
    # column B is the client's own lookup key 'material-shipto'; it has no header
    for key, spec, revised in _rows(workbook, "Customer Spec", [1, "Spec.", "REV Spec"]):
        key, spec = _code(key), _code(revised) or _code(spec)
        if not key or not spec:
            continue
        product = master.product_of("%s-%s" % (key.partition("-")[0], spec))
        if product is not None:
            master.customer_product.setdefault(key, product)
    return master


# ----------------------------------------------------------------------------
# stock and lots in QC
# ----------------------------------------------------------------------------
def batch_date(batch: str, report_day: date) -> Optional[date]:
    """The production date in a batch number: '912042HM' -> 2026-12-04.

    First digit = year (2025 is 8, 2026 is 9, 2027 is 0), then month and day;
    the lot of the day and the market code follow. None when it does not
    read as a date on or before the report.
    """
    match = _BATCH_DATE.match(batch)
    if match is None:
        return None
    digit, month, day = (int(part) for part in match.groups())
    year = report_day.year - (report_day.year + 3 - digit) % 10
    try:
        made = date(year, month, day)
    except ValueError:
        return None
    return made if made <= report_day else None


def parse_stock(workbook, master: Master, qc_days: int, ledger: Optional[_Ledger] = None
                ) -> Tuple[date, List[StockRow], List[QcLot]]:
    """The latest ZMMR021 report -> (its date, stock per product, lots in QC)."""
    ledger = ledger or _Ledger()
    rows = [(_day(day), *cells) for day, *cells in _rows(workbook, "ZMMR021", [
        "date", "Mat+Spec", "Batch", "On-Off", "Base Unit of Measure",
        "Unrestricted", "In Quality Insp#", "Blocked"])]
    report_day = max((row[0] for row in rows if row[0] is not None), default=None)
    if report_day is None:
        raise ClientFileError("the stock report has no dated rows")

    stock: Dict[str, float] = {}
    lots: Dict[str, dict] = {}
    for day, spec, batch, on_off, unit, unrestricted, in_qc, blocked in rows:
        if day != report_day:
            continue                       # an older day: only the latest one is a snapshot
        factor = TON_UNITS.get(_code(unit))
        if factor is None:
            raise ClientFileError("unit '%s' in the stock report is not supported (use KG or TO)" % _text(unit))
        spec, batch = _code(spec), _code(batch)
        free, waiting, held = (_number(v) * factor for v in (unrestricted, in_qc, blocked))
        if held > 0:
            ledger.add("Stock", "blocked", held, spec)
        if free <= 0 and waiting <= 0:
            continue
        product = master.product_of(spec)
        if product is None:
            if _code(on_off) == "OFF":
                reason = "off-grade material"
            elif spec.endswith("-" + NON_PRIME):
                reason = "non-prime (market code Z)"
            else:
                reason = "code is not in the product master"
            ledger.add("Stock", reason, free + waiting, spec)
            continue
        if free > 0:
            stock[product] = stock.get(product, 0.0) + free
        if waiting > 0:
            made = batch_date(batch, report_day)
            if made is None:
                ledger.add("Lots in QC", "no production date in the batch number, planned from the report date",
                           waiting, batch)
                made = report_day
            # one batch can sit in several storage locations
            lot = lots.setdefault("%s-%s" % (spec.partition("-")[0], batch),
                                  {"material_no": product, "tons": 0.0, "produced_date": made})
            lot["tons"] += waiting

    earliest = report_day + timedelta(days=1)
    return (
        report_day,
        [StockRow(material_no=code, on_hand_tons=round(tons, 3)) for code, tons in sorted(stock.items())],
        [QcLot(lot_no=lot_no, material_no=lot["material_no"], tons=round(lot["tons"], 3),
               produced_date=lot["produced_date"], status="in_qc",
               release_date=max(lot["produced_date"] + timedelta(days=qc_days), earliest))
         for lot_no, lot in sorted(lots.items())],
    )


# ----------------------------------------------------------------------------
# sales orders
# ----------------------------------------------------------------------------
def parse_orders(workbook, master: Master, stock_date: date, ledger: Optional[_Ledger] = None) -> List[SalesOrder]:
    """ZSDR001 lines -> sales orders of the products the ship-to buys."""
    ledger = ledger or _Ledger()
    seen = set()
    by_order: Dict[str, list] = {}
    for material, quantity, loading, ship_to, order_no in _rows(workbook, "ZSDR001", [
            "Material", "Order Qty_TON", "LoadingDate", "Ship-to Code", "Sales Order"]):
        material, ship_to, order_no = _code(material), _code(ship_to), _text(order_no)
        tons, due = round(_number(quantity), 3), _day(loading)
        line = (order_no, material, due, tons, ship_to)
        if line in seen:
            ledger.add("Sales orders", "identical copy of a line that is already counted", tons,
                       due.strftime("%Y-%m") if due else "")
            continue
        seen.add(line)
        if not order_no or due is None or tons <= 0:
            ledger.add("Sales orders", "no order number, loading date or quantity", max(tons, 0.0), order_no)
            continue
        key = "%s-%s" % (material, ship_to)
        product = master.customer_product.get(key)
        if product is None:
            ledger.add("Sales orders", "no customer spec for this material and ship-to, %s"
                       % ("still open" if due > stock_date else "already shipped"), tons, key)
            continue
        by_order.setdefault(order_no, []).append((due, product, tons, ship_to))

    orders = []
    for order_no, lines in sorted(by_order.items()):
        for number, (due, product, tons, ship_to) in enumerate(sorted(lines), start=1):
            shipped = due <= stock_date
            orders.append(SalesOrder(
                order_no=order_no, item_no=number * 10, material_no=product, tons=tons,
                shipped_tons=tons if shipped else 0.0, due_date=due,
                status="closed" if shipped else "open", ship_to=ship_to or None))
    return orders


# ----------------------------------------------------------------------------
# reading the folder
# ----------------------------------------------------------------------------
def _folder() -> Path:
    from forecasting import data

    return data.DATA_DIR


def _status_file() -> Optional[Path]:
    return next(iter(sorted(_folder().glob(STATUS_FILES))), None)


def available() -> bool:
    """True when the two files every plan needs are in the folder."""
    return all((_folder() / name).is_file() for name in (MASTER_FILE, SAP_FILE))


def _stamp(path: Path) -> tuple:
    info = path.stat()
    return str(path), info.st_mtime_ns, info.st_size


_cache: Dict[str, tuple] = {}              # what -> (file stamps, value)
_cache_lock = threading.RLock()


def _cached(what: str, paths: List[Path], read):
    """`read()`, repeated only when one of the files changed."""
    stamps = tuple(_stamp(p) for p in paths)
    with _cache_lock:
        if what not in _cache or _cache[what][0] != stamps:
            _cache[what] = (stamps, read())
        return _cache[what][1]


@contextmanager
def _open(path: Path):
    import openpyxl

    # data_only: the values Excel saved, not the formulas
    workbook = openpyxl.load_workbook(path, read_only=True, data_only=True)
    try:
        yield workbook
    finally:
        workbook.close()                   # Windows cannot replace a file that is still open


def _plant() -> Tuple[List[str], int]:
    from optimization.engine import _load_config

    config = _load_config()
    return list(config["grades"]), int(config["planning"]["qc_days"])


def load_master() -> Optional[Master]:
    """The product master workbook, or None when it is not in the folder."""
    path = _folder() / MASTER_FILE
    if not path.is_file():
        return None

    def read():
        with _open(path) as workbook:
            return parse_master(workbook, _plant()[0])

    return _cached("master", [path], read)


def load() -> ClientData:
    """All client files as planning records (raises ClientFileError / OSError)."""
    status = _status_file()
    paths = [_folder() / MASTER_FILE, _folder() / SAP_FILE] + ([status] if status else [])
    return _cached("all", paths, lambda: _read(paths, status))


def _read(paths: List[Path], status: Optional[Path]) -> ClientData:
    from planning_data.sale_forecast import parse_sale_forecast

    groups, qc_days = _plant()
    ledger = _Ledger()
    with _open(paths[0]) as workbook:
        master = parse_master(workbook, groups, ledger)
    with _open(paths[1]) as workbook:
        stock_date, stock, lots = parse_stock(workbook, master, qc_days, ledger)
        orders = parse_orders(workbook, master, stock_date, ledger)
    forecasts: List[Forecast] = []
    if status is not None:
        with _open(status) as workbook:
            forecasts, skipped, _ = parse_sale_forecast(
                workbook, groups, stock_date.replace(day=1), master.group_of_name)
        for segment in skipped:
            ledger.add("Sale forecast", "segment has no plant group", example=segment)
    return ClientData(
        snapshot_date=stock_date, products=master.products, stock=stock, lots=lots, orders=orders,
        forecasts=forecasts, left_out=ledger.items(),
        files=[{"name": p.name, "modified": datetime.fromtimestamp(p.stat().st_mtime).date().isoformat()}
               for p in paths])


# ----------------------------------------------------------------------------
# writing to the planning stores
# ----------------------------------------------------------------------------
def write(data: ClientData, product_store, planning_store, dry_run: bool = False) -> dict:
    """Bring the stores in line with the files; returns what changed.

    Products are only added: the group, name and minimum stock of an existing
    one are the planner's. The stock report is the full picture of its day, so
    a lot that is no longer in QC has been released, and an item that an order
    no longer lists is cancelled. Safe to repeat.
    """
    from planning_data.sale_forecast import SALE_EDITOR

    known = {p.material_no for p in product_store.list()}
    new_products = [p for p in data.products if p.material_no not in known]
    still_in_qc = {lot.lot_no for lot in data.lots}
    released = [
        lot.model_copy(update={
            "status": "released",
            "release_date": max(lot.produced_date, min(lot.release_date, data.snapshot_date))})
        for lot in planning_store.qc_lots("in_qc")
        if lot.lot_no not in still_in_qc and lot.produced_date <= data.snapshot_date
    ]
    listed = {(o.order_no, o.item_no) for o in data.orders}
    listed_orders = {o.order_no for o in data.orders}
    open_before = planning_store.sales_orders(status="open")
    dropped = [o.model_copy(update={"status": "cancelled"}) for o in open_before
               if o.order_no in listed_orders and (o.order_no, o.item_no) not in listed]

    if not dry_run:
        for product in new_products:
            product_store.create(product)
        planning_store.replace_stock(data.snapshot_date, data.stock, EDITOR)
        planning_store.upsert_qc_lots(data.lots + released)
        planning_store.upsert_sales_orders(data.orders + dropped)
        planning_store.delete_forecasts_by_editor(SALE_EDITOR)
        planning_store.upsert_forecasts(data.forecasts, SALE_EDITOR)
    return {
        "products_added": len(new_products),
        "lots_released": len(released),
        "items_cancelled": len(dropped),
        "open_orders_not_in_file": sum(1 for o in open_before if o.order_no not in listed_orders),
    }


def import_files(dry_run: bool = False) -> dict:
    """Read the files now and write them to the planning data in use.

    In memory mode the fictitious sample data makes way for the files: the
    two are never mixed. Raises ClientFileError / OSError (files),
    StoreUnavailable or WriteRejected (database).
    """
    import database
    from planning_data import products, store

    data = load()
    if not database.is_configured() and products.memory_store().source == "sample":
        product_store, planning_store = products.MemoryProductStore(source="client_files"), store.MemoryPlanningStore()
        changes = write(data, product_store, planning_store, dry_run)
        if not dry_run:
            products.set_memory_store(product_store)
            store.set_memory_store(planning_store)
    else:
        changes = write(data, products.get_store(), store.get_store(), dry_run)
    return {"dry_run": dry_run, **data.summary(), "changes": changes}


# ----------------------------------------------------------------------------
# memory mode
# ----------------------------------------------------------------------------
_last_error: Optional[str] = None


def _forced_sample() -> bool:
    return os.getenv("IBP_SAMPLE_DATA", "").strip().lower() in {"1", "true", "yes"}


def for_memory_mode() -> Optional[ClientData]:
    """What the memory stores start with: the client's files, or None for the
    sample data (no files, IBP_SAMPLE_DATA set, or files that cannot be read -
    then last_error() says why, so the page never passes it off as real)."""
    global _last_error
    _last_error = None
    if _forced_sample() or not available():
        return None
    try:
        return load()
    except Exception as exc:
        _last_error = str(exc)
        log.exception("[Planning data] The client files could not be read: starting with the sample data")
        return None


def source() -> dict:
    """What the planning data in use was filled with, for /api/health."""
    import database
    from planning_data import products, store

    if database.is_configured():
        return {"source": "database"}
    name = products.memory_store().source
    snapshot = store.memory_store().stock_snapshot().snapshot_date
    status = {"source": name, "snapshot_date": snapshot.isoformat() if snapshot else None}
    if name == "sample" and _last_error:
        status["error"] = _last_error
    return status
