"""Import and read the planning data: stock, QC lots, sales orders, forecasts.

Imports take the CSV file as the raw request body (Content-Type: text/csv),
for example:

    curl -X POST "http://localhost:8080/api/v1/imports/sales-orders?dry_run=true" \\
         -H "Content-Type: text/csv" --data-binary @sap_sales_orders.csv

Every import is all-or-nothing. A file with any error is rejected with 422
and a report naming each line and column; a good file answers 200 with
how many rows were inserted / updated (dry_run=true: what would happen,
nothing is kept). Materials must already be in the product master.

No login yet (roadmap step 5): anyone who can reach the backend can import
stock or hand-enter stock adjustments.
"""

import logging
import re
from datetime import date, datetime, timezone
from typing import List, Literal, Optional

from fastapi import APIRouter, HTTPException, Path, Query, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from optimization.engine import plant_groups
from optimization.planning import product_demand_grid
from planning_data import imports, products, stock_workbook, store, workflow
from planning_data.market_aliases import codespec_aliases
from planning_data.records import (
    Forecast, QcLot, SalesOrder, SalesOrderBatch, SalesOrderChange, StockAdjustment, StockSnapshot,
)
from planning_data.sql import StoreUnavailable, WriteRejected

log = logging.getLogger("ibp.api.planning")

router = APIRouter(tags=["planning data"])

def _editor():
    # a fresh Query per parameter: one shared instance would carry the first parameter's name
    return Query(default=products.DEFAULT_EDITOR, min_length=1, max_length=50)


CSV_BODY = {
    "requestBody": {
        "required": True,
        "content": {"text/csv": {"schema": {"type": "string", "format": "binary"}}},
    }
}


def _unavailable(action: str) -> HTTPException:
    log.exception("[Database] Planning data: %s", action)
    return HTTPException(status_code=503, detail="Database unavailable: %s" % action)


async def _upload(request: Request) -> bytes:
    data = await request.body()
    if len(data) > imports.MAX_BYTES:
        raise HTTPException(status_code=413, detail="File too large (limit %d MB)" % (imports.MAX_BYTES // 2**20))
    if not data.strip():
        raise HTTPException(status_code=422, detail="The request body is empty: send the CSV file as the body")
    return data


def _product_index() -> dict:
    try:
        return {p.material_no: p for p in products.get_store().list()}
    except StoreUnavailable:
        raise _unavailable("could not load the product master")


def _finish(parsed: imports.Parsed, dry_run: bool, write) -> JSONResponse:
    """Reject a file with errors (422), otherwise write it and report the counts."""
    report = dict(parsed.report(), dry_run=dry_run)
    if parsed.errors:
        return JSONResponse(status_code=422, content={
            "detail": "%d problem(s) in the %s file - nothing was imported" % (len(parsed.errors), parsed.kind),
            "report": report,
        })
    try:
        result = write()
    except WriteRejected as exc:
        return JSONResponse(status_code=422, content={"detail": str(exc), "report": report})
    except StoreUnavailable:
        raise _unavailable("%s file NOT imported" % parsed.kind)
    return JSONResponse(status_code=200, content=dict(report, **result.as_dict()))


# ----------------------------------------------------------------------------
# imports
# ----------------------------------------------------------------------------
@router.post("/api/v1/imports/stock", openapi_extra=CSV_BODY)
async def handle_import_stock(request: Request, stock_date: Optional[date] = None,
                              dry_run: bool = False, loaded_by: str = _editor()):
    """SAP stock list. Replaces the whole snapshot of its date (from the
    'Stock Date' column, or `stock_date` when the file has none)."""
    data = await _upload(request)

    def run():
        parsed = imports.parse_stock(data, _product_index(), stock_date)
        return _finish(parsed, dry_run, lambda: store.get_store().replace_stock(
            parsed.snapshot_date, parsed.records, loaded_by, dry_run=dry_run))

    return await run_in_threadpool(run)


@router.post("/api/v1/imports/stock-workbook")
async def handle_import_stock_workbook(dry_run: bool = False, loaded_by: str = _editor()):
    """Stock from the Product Status workbook's InventoryDaily_ZMMR021
    sheet: the raw SAP stock report per material and batch, where the
    batch name carries the market code ('908301HM' -> 400003-HM). Keeps
    the UNRESTRICTED tons of the latest dated rows and replaces the whole
    snapshot of that date, like every stock import. dry_run=true counts
    the rows without keeping them."""
    def run():
        with workflow.state() as data:
            catalog = workflow.Catalog(products.get_store().list(), data.get("codes", {}))
        workbook = stock_workbook.load_status_workbook()
        try:
            parsed = stock_workbook.parse(workbook, catalog.owner)
        finally:
            workbook.close()
        return _finish(parsed, dry_run, lambda: workflow.write_workbook_stock(parsed, loaded_by, dry_run))

    try:
        return await run_in_threadpool(run)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


@router.post("/api/v1/imports/qc-lots", openapi_extra=CSV_BODY)
async def handle_import_qc_lots(request: Request, dry_run: bool = False):
    """SAP inspection lots, upserted by lot number."""
    data = await _upload(request)

    def run():
        parsed = imports.parse_qc_lots(data, _product_index())
        return _finish(parsed, dry_run, lambda: store.get_store().upsert_qc_lots(parsed.records, dry_run=dry_run))

    return await run_in_threadpool(run)


@router.post("/api/v1/imports/sales-orders", openapi_extra=CSV_BODY)
async def handle_import_sales_orders(request: Request, dry_run: bool = False):
    """SAP sales order items, upserted by order + item. Items missing from the
    file are left as they are: close them by sending Completed or Rejected."""
    data = await _upload(request)

    def run():
        parsed = imports.parse_sales_orders(data, _product_index())
        return _finish(parsed, dry_run, lambda: store.get_store().upsert_sales_orders(parsed.records, dry_run=dry_run))

    return await run_in_threadpool(run)


@router.post("/api/v1/imports/sales-orders/batch")
def handle_sales_order_batch(batch: SalesOrderBatch, dry_run: bool = False):
    """Upsert a JSON batch by order and item, atomically and with source timestamps."""
    products_by_material = _product_index()
    aliases = codespec_aliases()
    errors, records, seen, source_times = [], [], set(), {}
    for index, item in enumerate(batch.orders):
        key = (item.order_no.casefold(), item.item_no)
        material = item.material_no.upper()
        material = material if material in products_by_material else aliases.get(material, material)
        if key in seen:
            errors.append({"loc": ["body", "orders", index, "item_no"], "msg": "duplicate order and item"})
        if material not in products_by_material:
            errors.append({
                "loc": ["body", "orders", index, "material_no"],
                "msg": f"unknown material {material}; add it to the product master first",
            })
        seen.add(key)
        records.append(SalesOrder(
            order_no=item.order_no, item_no=item.item_no, material_no=material,
            tons=float(item.tons), shipped_tons=float(item.shipped_tons), due_date=item.due_date,
            status=item.status, ship_to=item.ship_to,
        ))
        if item.source_updated_at is not None:
            source_times[key] = item.source_updated_at
    if errors:
        raise HTTPException(status_code=422, detail=errors)
    try:
        result = store.get_store().upsert_sales_orders(records, dry_run=dry_run, source_times=source_times)
    except WriteRejected as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except StoreUnavailable:
        raise _unavailable("sales order batch could not be imported")
    return {"dry_run": dry_run, "inserted": result.inserted, "updated": result.updated, "skipped": result.skipped}


@router.post("/api/v1/imports/forecasts", openapi_extra=CSV_BODY)
async def handle_import_forecasts(request: Request, dry_run: bool = False, updated_by: str = _editor()):
    """Monthly forecast per product group (GroupCode, ForecastMonth, Source, Tons),
    upserted by group + month + source."""
    data = await _upload(request)

    def run():
        parsed = imports.parse_forecasts(data, [g["id"] for g in plant_groups()])
        return _finish(parsed, dry_run, lambda: store.get_store().upsert_forecasts(
            parsed.records, updated_by, dry_run=dry_run))

    return await run_in_threadpool(run)


# ----------------------------------------------------------------------------
# hand-entered stock
# ----------------------------------------------------------------------------
class StockAdjustmentUpdate(BaseModel):
    tons: Optional[float] = Field(default=None, ge=0, allow_inf_nan=False)


@router.put("/api/v1/stock-adjustments/{material_no}", response_model=Optional[StockAdjustment])
def handle_set_stock_adjustment(material_no: str, req: StockAdjustmentUpdate,
                                updated_by: str = _editor(), by_product: bool = False) -> Optional[StockAdjustment]:
    """Hand-enter one material's on-hand stock: the planner's corrected
    figure, used instead of the imported snapshot value and also when no
    snapshot has been imported at all (e.g. before the SAP feed arrives).
    `tons: null` clears the adjustment back to the imported value."""
    key = material_no.strip().upper()
    product_index = _product_index()
    try:
        if by_product:
            with workflow.state(write=True) as data:
                catalog = workflow.Catalog(product_index.values(), data.get("codes", {}))
                product = catalog.product_key(key)
                if product is None:
                    raise WriteRejected(f"{key} is not in the product master")
                adjustment = None if req.tons is None else StockAdjustment(
                    material_no=product, adjust_tons=round(req.tons, 3),
                    updated_at=datetime.now(timezone.utc), updated_by=updated_by,
                )
                data.setdefault("product_stock_adjustments", {})[product] = (
                    adjustment.model_dump(mode="json") if adjustment else None
                )
                return adjustment
        if key in product_index:
            return store.get_store().set_stock_adjustment(key, req.tons, updated_by)
        with workflow.state(write=True) as data:
            catalog = workflow.Catalog(product_index.values(), data.get("codes", {}))
            if key not in catalog.owner:
                raise WriteRejected(f"{key} is not in the product master")
            adjustments = data.setdefault("stock_adjustments", {})
            if req.tons is None:
                adjustments.pop(key, None)
                return None
            adjustment = StockAdjustment(material_no=key, adjust_tons=round(req.tons, 3),
                                         updated_at=datetime.now(timezone.utc), updated_by=updated_by)
            adjustments[key] = adjustment.model_dump(mode="json")
            return adjustment
    except StoreUnavailable:
        raise _unavailable("could not save the stock adjustment")


# ----------------------------------------------------------------------------
# reads
# ----------------------------------------------------------------------------
@router.get("/api/v1/stock", response_model=StockSnapshot)
def handle_read_stock(on: Optional[date] = None, by_product: bool = False) -> StockSnapshot:
    """The latest stock snapshot (on or before `on` when given) plus every
    hand-entered stock adjustment."""
    try:
        with workflow.state() as data:
            snapshot = workflow.stock_at(data, store.get_store().stock_snapshot(on), on)
            if not by_product:
                return snapshot
            catalog = workflow.Catalog(products.get_store().list(), data.get("codes", {}))
            return catalog.product_stock(snapshot, data.get("product_stock_adjustments", {}))
    except StoreUnavailable:
        raise _unavailable("could not load stock")


@router.get("/api/v1/qc-lots", response_model=List[QcLot])
def handle_read_qc_lots(status: Optional[Literal["in_qc", "released", "rejected"]] = None) -> List[QcLot]:
    try:
        return store.get_store().qc_lots(status)
    except StoreUnavailable:
        raise _unavailable("could not load QC lots")


@router.get("/api/v1/sales-orders", response_model=List[SalesOrder])
def handle_read_sales_orders(status: Optional[Literal["open", "closed", "cancelled"]] = None,
                             due_from: Optional[date] = None, due_to: Optional[date] = None) -> List[SalesOrder]:
    try:
        with workflow.state() as data:
            if "snapshot" not in data:
                return store.get_store().sales_orders(status, due_from, due_to)
            catalog = workflow.Catalog(products.get_store().list(), data.get("codes", {}))
            orders, pending = workflow.resolve(data, catalog, [])
            return [o for o in orders + pending if (not status or o.status == status)
                    and (not due_from or o.due_date >= due_from) and (not due_to or o.due_date <= due_to)]
    except StoreUnavailable:
        raise _unavailable("could not load sales orders")


@router.patch("/api/v1/sales-orders/{order_no:path}/{item_no}", response_model=SalesOrder)
def handle_update_sales_order(
    change: SalesOrderChange,
    order_no: str = Path(min_length=1, max_length=20),
    item_no: int = Path(gt=0, le=2_147_483_647),
):
    """Edit an existing order item while keeping shipped tons and its identity."""
    changes = change.model_dump(exclude_unset=True)
    if "tons" in changes:
        changes["tons"] = float(changes["tons"])
    try:
        with workflow.state() as data:
            pipeline_owned = "snapshot" in data
        if pipeline_owned:
            raise HTTPException(status_code=409, detail="Order changes must come from the SAP/ZSDR snapshot.")
        order = store.get_store().update_sales_order(order_no, item_no, changes)
    except WriteRejected as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except StoreUnavailable:
        raise _unavailable("sales order could not be updated")
    if order is None:
        raise HTTPException(status_code=404, detail="Sales order item not found")
    return order


@router.get("/api/v1/forecasts", response_model=List[Forecast])
def handle_read_forecasts(month_from: Optional[date] = None, month_to: Optional[date] = None) -> List[Forecast]:
    try:
        return store.get_store().forecasts(month_from, month_to)
    except StoreUnavailable:
        raise _unavailable("could not load forecasts")


# ----------------------------------------------------------------------------
# hand-set forecasts (planner edits on the /optimize page)
# ----------------------------------------------------------------------------
_MONTH_RE = re.compile(r"^\d{4}-(0[1-9]|1[0-2])$")


def _parse_month(text: str) -> date:
    if not _MONTH_RE.match(text or ""):
        raise HTTPException(status_code=422, detail="Month must look like '2026-11'")
    year, month = int(text[:4]), int(text[5:7])
    return date(year, month, 1)


def _shift_month(first: date, count: int) -> date:
    total = first.month - 1 + count
    return date(first.year + total // 12, total % 12 + 1, 1)


def _plant_group_ids() -> List[str]:
    return [g["id"] for g in plant_groups()]


@router.get("/api/v1/product-demand-grid")
def handle_product_demand_grid(start_month: str, months: int = Query(default=3, ge=1, le=12)) -> list:
    """Product order floors and proposed demand derived from stored grade forecasts."""
    first = _parse_month(start_month)
    month_starts = [_shift_month(first, offset) for offset in range(months)]
    try:
        st = store.get_store()
        data, catalog, orders, missing = workflow.read_inputs()
        if missing:
            raise HTTPException(status_code=422, detail=f"Complete {len(missing)} order mapping(s) in Planning Data.")
        grid = product_demand_grid(
            _plant_group_ids(), [catalog.by_key[k] for k in catalog.codes], catalog.logical_orders(orders),
            st.forecasts(first, month_starts[-1]), month_starts,
        )
        for row in grid:
            for cell in row["months"]:
                saved = data.get("demand", {}).get(cell["month"].isoformat())
                if saved:
                    cell["version"] = saved["version"]
                    cell["saved_tons"] = saved["values"].get(row["material_no"])
        return grid
    except StoreUnavailable:
        raise _unavailable("could not load the product demand grid")


class ForecastUpdate(BaseModel):
    tons: float = Field(ge=0, allow_inf_nan=False)


class ForecastCell(BaseModel):
    group_code: str
    month: date
    tons: Optional[float] = None
    source: Optional[Literal["manual", "engine"]] = None
    updated_by: Optional[str] = None
    ordered_tons: float = 0.0


@router.get("/api/v1/forecast-grid", response_model=List[ForecastCell])
def handle_forecast_grid(start_month: str, months: int = Query(default=3, ge=1, le=12)) -> List[ForecastCell]:
    """The effective monthly forecast per plant group over the given months -
    the manual row when one exists, else the engine's - plus each month's
    order tons, which is the floor a hand-set forecast may not go below."""
    first = _parse_month(start_month)
    last = _shift_month(first, months - 1)
    try:
        st = store.get_store()
        rows = st.forecasts(first, last)
        ordered = workflow.ordered_by_month(st, _plant_group_ids(), first, _shift_month(last, 1))
    except StoreUnavailable:
        raise _unavailable("could not load the forecast grid")
    effective = {}
    for row in rows:
        key = (row.group_code, row.forecast_month)
        if row.source == "manual" or key not in effective:
            effective[key] = row
    cells = []
    for group in _plant_group_ids():
        month = first
        for _ in range(months):
            row = effective.get((group, month))
            cells.append(ForecastCell(
                group_code=group, month=month,
                tons=row.tons if row else None, source=row.source if row else None,
                updated_by=row.updated_by if row else None,
                ordered_tons=ordered.get((group, month), 0.0)))
            month = _shift_month(month, 1)
    return cells


@router.put("/api/v1/forecasts/{group_code}/{month}", response_model=Forecast)
def handle_set_forecast(group_code: str, month: str, req: ForecastUpdate,
                        updated_by: str = _editor()) -> Forecast:
    """Hand-set the effective monthly forecast of one group as a 'manual'
    row that overrides the engine's and the Sale forecast's number. The
    planner's rule: orders keep their own due dates and priority, so the
    hand-set forecast may never sit below the month's actual order tons -
    the part above them is demand without a due date, produced within the
    month."""
    month_date = _parse_month(month)
    if group_code not in _plant_group_ids():
        raise HTTPException(status_code=422, detail="%s is not a plant group" % group_code)
    try:
        st = store.get_store()
        ordered = workflow.ordered_by_month(st, [group_code], month_date, _shift_month(month_date, 1)) \
            .get((group_code, month_date), 0.0)
        if req.tons < ordered - 1e-9:
            raise HTTPException(status_code=422, detail=(
                "Forecast for %s %s cannot go below the month's order tons (%s t): "
                "orders keep their own due dates, the hand-set forecast only adds demand above them"
                % (group_code, month, format(ordered, "g"))))
        st.upsert_forecasts([Forecast(group_code=group_code, forecast_month=month_date,
                                      source="manual", tons=req.tons)], updated_by)
        return next(f for f in st.forecasts(month_date, month_date)
                    if f.group_code == group_code and f.source == "manual")
    except StoreUnavailable:
        raise _unavailable("could not save the hand-set forecast")


@router.delete("/api/v1/forecasts/{group_code}/{month}/manual")
def handle_clear_forecast(group_code: str, month: str) -> dict:
    """Remove the hand-set forecast of one group and month: the engine's or
    the Sale forecast's number shows through again (re-run the Sale forecast
    import to restore that file's value)."""
    month_date = _parse_month(month)
    if group_code not in _plant_group_ids():
        raise HTTPException(status_code=422, detail="%s is not a plant group" % group_code)
    try:
        return {"deleted": store.get_store().delete_forecast(group_code, month_date)}
    except StoreUnavailable:
        raise _unavailable("could not clear the hand-set forecast")
