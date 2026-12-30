"""Live Planning Data workbook views and SAP/ZSDR snapshot entry points."""
from fastapi import APIRouter, HTTPException, Request
from starlette.concurrency import run_in_threadpool

from planning_data import imports, products, ship_to_workbook, store, workflow
from planning_data.workflow import CodeList, Mapping, OrderSnapshot
from planning_data.sql import WriteRejected

router = APIRouter(prefix="/api/v1", tags=["planning workflow"])


@router.get("/planning-workflow")
def workspace():
    data, catalog, orders, pending = workflow.read_inputs()
    raw_stock = workflow.stock_at(data, store.get_store().stock_snapshot())
    snapshot = catalog.product_stock(raw_stock, data.get("product_stock_adjustments", {}))
    stocks = {r.material_no: r.on_hand_tons for r in snapshot.rows}
    stocks.update({r.material_no: r.adjust_tons for r in snapshot.adjustments})
    ordered = {}
    for order in catalog.logical_orders(orders):
        ordered[order.material_no] = ordered.get(order.material_no, 0) + order.open_tons
    mappings = workflow.current_mappings(data)
    order_rows = []
    for order in orders:
        source_material = order.source_material_no or order.material_no
        rule = mappings.get((source_material.split("-")[0], order.ship_to))
        order_rows.append({**order.model_dump(), "source_material_no": source_material,
                           "product_key": catalog.product_key(order.material_no),
                           "customer": rule["customer"] if rule else None})
    return {
        "products": [dict(material_no=key, description=catalog.by_key[key].description,
                          group_code=catalog.by_key[key].group_code, is_active=catalog.by_key[key].is_active,
                          codes=codes, code_specs=data.get("code_specs", {}).get(key, codes),
                          stock_tons=stocks.get(key), open_tons=ordered.get(key, 0))
                     for key, codes in catalog.codes.items()],
        "mappings": list(mappings.values()), "orders": order_rows, "pending": pending,
        "source_updated_at": data.get("snapshot", {}).get("source_updated_at"),
        "stock_date": snapshot.snapshot_date,
    }


@router.put("/planning-workflow/products/{key}/codes")
def set_codes(key: str, req: CodeList):
    with workflow.state(write=True) as data:
        catalog = workflow.Catalog(products.get_store().list(), data.get("codes", {}))
        workflow.assign_code_specs(data, catalog, key, req.codes)
    return {"codes": req.codes}


@router.put("/planning-workflow/ship-to")
def set_mapping(req: Mapping):
    with workflow.state(write=True) as data:
        catalog = workflow.Catalog(products.get_store().list(), data.get("codes", {}))
        workflow.assign_mapping(data, catalog, req)
    return req


@router.post("/planning-workflow/ship-to/from-workbook")
async def import_rules(request: Request):
    content = bytearray()
    async for chunk in request.stream():
        content.extend(chunk)
        if len(content) > imports.MAX_BYTES:
            raise HTTPException(status_code=413, detail="The workbook is too large")
    return await run_in_threadpool(save_workbook_rules, content)


def save_workbook_rules(content):
    with workflow.state(write=True) as data:
        catalog = workflow.Catalog(products.get_store().list(), data.get("codes", {}))
        candidates, ambiguous = ship_to_workbook.read_rules(content, catalog.product_key)
        rules = data.setdefault("mappings", [])
        existing = workflow.current_mappings(data)
        additions = [r for r in candidates if workflow.mapping_key(r) not in existing]
        rules.extend(additions)
    return {"inserted": len(additions), "ambiguous_pairs": ambiguous}


@router.put("/planning-workflow/monthly-demand")
def save_monthly_demand(req: workflow.DemandDraft):
    if not req.months or req.months.keys() != req.versions.keys():
        raise WriteRejected("Send a version for every edited month")
    with workflow.state(write=True) as data:
        catalog = workflow.Catalog(products.get_store().list(), data.get("codes", {}))
        legacy = [] if "snapshot" in data else store.get_store().sales_orders()
        orders, pending = workflow.resolve(data, catalog, legacy)
        if pending:
            raise WriteRejected("Complete the order mappings before saving demand")
        floors = {}
        for o in catalog.logical_orders(orders):
            if o.status != "cancelled":
                key = (o.due_date.replace(day=1), o.material_no)
                floors[key] = floors.get(key, 0) + o.tons
        saved = data.setdefault("demand", {})
        for month, values in req.months.items():
            key = month.isoformat()
            if month.day != 1 or saved.get(key, {}).get("version", 0) != req.versions[month]:
                raise WriteRejected("Demand has changed. Close the editor and refresh before retrying.")
            for product, tons in values.items():
                if product not in catalog.codes or not catalog.by_key[product].is_active:
                    raise WriteRejected(f"Unavailable product: {product}")
                if tons < floors.get((month, product), 0) - 1e-9:
                    raise WriteRejected(f"{product}: demand is below the latest order total")
            saved[key] = {"version": req.versions[month] + 1, "values": values}
    return {"saved": len(req.months)}


@router.put("/imports/sales-orders/snapshot")
def replace_orders(req: OrderSnapshot):
    with workflow.state(write=True) as data:
        workflow.accept_snapshot(data, req)
    return {"source_updated_at": req.source_updated_at, "rows": len(req.orders)}


@router.put("/imports/stock/snapshot")
def replace_stock(req: workflow.StockFeed):
    with workflow.state(write=True) as data:
        catalog = workflow.Catalog(products.get_store().list(), data.get("codes", {}))
        codes = [r.material_no for r in req.rows]
        if len(set(codes)) != len(codes) or any(c not in catalog.owner for c in codes):
            raise WriteRejected("Stock requires one row per registered full material code")
        snapshots = data.setdefault("stock", {})
        key = req.snapshot_date.isoformat()
        previous = snapshots.get(key)
        if previous and key not in data.get("stock_sources", {}):
            old = workflow.StockFeed.model_validate(previous)
            if old.source_updated_at > req.source_updated_at or (old.source_updated_at == req.source_updated_at and old.rows != req.rows):
                raise WriteRejected("An equal or newer stock version has already been loaded")
        snapshots[key] = req.model_dump(mode="json")
        data.get("stock_sources", {}).pop(key, None)
    return {"snapshot_date": req.snapshot_date, "rows": len(req.rows)}
