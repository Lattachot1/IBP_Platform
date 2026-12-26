"""Which open orders the stock and the lots in QC already serve.

No solver and no plan: the inputs and the serving rule of the plan
(optimization.planning) with nothing new produced. The overview page shows
from it what is covered, what still has to be made, and by when.
"""

from collections import defaultdict
from datetime import date, timedelta
from typing import List

from optimization.planning import PlanInputs, ProductInput, _fifo_ready, load_inputs

HORIZON_DAYS = 366        # far enough ahead for every open order

SUMS = ("orders", "open_tons", "stock_tons", "qc_tons", "covered_tons", "to_produce_tons",
        "orders_to_produce", "late_orders", "late_tons")


def _product_row(p: ProductInput, orders: list, inputs: PlanInputs) -> dict:
    """Orders are served in due-date order, as in the plan.

    An order is late when it is not ready by its due date and new output
    cannot help: made on the first day, it leaves QC only qc_days later.
    """
    first_output = inputs.start + timedelta(days=inputs.qc_days)
    ready = _fifo_ready([o.open_tons for o in orders], [(0, p.start_stock)] + sorted(p.receipts.items()))
    to_produce = [o for o, day in zip(orders, ready) if day is None]
    late = [o for o, day in zip(orders, ready)
            if o.due_date < first_output
            and (day is None or inputs.start + timedelta(days=day) > o.due_date)]

    in_qc = sum(p.receipts.values())
    open_tons = sum(o.open_tons for o in orders)
    covered = min(open_tons, p.start_stock + in_qc)
    first_due = min((o.due_date for o in to_produce), default=None)
    return {
        "material_no": p.material_no,
        "description": p.description,
        "group": p.group,
        "orders": len(orders),
        "open_tons": round(open_tons, 1),
        "stock_tons": round(p.start_stock, 1),
        "qc_tons": round(in_qc, 1),
        "covered_tons": round(covered, 1),
        "to_produce_tons": round(open_tons - covered, 1),
        "orders_to_produce": len(to_produce),
        "late_orders": len(late),
        "late_tons": round(sum(o.open_tons for o in late), 1),
        # the earliest order that needs new output, and its last production day
        "first_due": first_due.isoformat() if first_due else None,
        "produce_by": (first_due - timedelta(days=inputs.qc_days)).isoformat() if first_due else None,
    }


def _summed(rows: List[dict]) -> dict:
    out = {key: round(sum(row[key] for row in rows), 1) for key in SUMS}
    for key in ("first_due", "produce_by"):
        out[key] = min((row[key] for row in rows if row[key]), default=None)
    return out


def order_coverage(inputs: PlanInputs) -> dict:
    """Coverage in total, per group and per product with open orders (most urgent first)."""
    orders_of = defaultdict(list)
    for order in inputs.orders:                 # in due-date order
        orders_of[order.material_no].append(order)
    rows = [_product_row(p, orders_of[p.material_no], inputs) for p in inputs.products]

    by_group = defaultdict(list)
    for row in rows:
        by_group[row["group"]].append(row)
    return {
        "snapshot_date": inputs.snapshot_date.isoformat() if inputs.snapshot_date else None,
        "start_date": inputs.start.isoformat(),
        "qc_days": inputs.qc_days,
        "totals": _summed(rows),
        "groups": [{"group": group, **_summed(items)} for group, items in by_group.items()],
        "products": sorted((row for row in rows if row["orders"]),
                           key=lambda row: (row["first_due"] or "9999", -row["to_produce_tons"], row["material_no"])),
        "warnings": inputs.warnings,
    }


def load_order_coverage() -> dict:
    """From the planning data in use, starting the day after its latest stock snapshot."""
    from optimization.engine import _load_config
    from planning_data import store

    config = _load_config()
    snapshot = store.get_store().stock_snapshot().snapshot_date
    start = snapshot + timedelta(days=1) if snapshot else date.today()
    return order_coverage(load_inputs(list(config["grades"]), start, HORIZON_DAYS, config["planning"]["qc_days"], {}))
