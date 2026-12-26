"""What-if changes to a plan from the planning data.

A scenario is a set of changes (schemas.PlanChanges): the plant stops, a
butadiene delivery slips, a customer moves an order, demand rises, QC takes
longer. Both planners take the same changes: /optimize/evaluate keeps a
schedule and shows what they do to it, /optimize makes the best new one.
They work on copies: the stored planning data never changes.

How a change meets the monthly demand:
- An order that is moved, resized or new takes its tons along, so the demand
  not ordered yet stays what it was in every month.
- More or less demand scales a month's total, but never below its orders.
"""

from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Dict, List, Optional

from optimization.schemas import PlanChanges
from planning_data.records import SalesOrder

PAIRS = ("RX1-2", "RX3-4")


class ChangeError(ValueError):
    """A change names something the plan does not know (API: 422)."""


def changes_of(req: dict) -> Optional[PlanChanges]:
    """The changes of a request, None when there are none."""
    raw = req.get("changes")
    return PlanChanges.model_validate(raw) if raw else None


# ----------------------------------------------------------------------------
# orders, forecast and QC
# ----------------------------------------------------------------------------
@dataclass
class PlanRecords:
    """The planning records a plan is built from."""

    lots: list
    orders: List[SalesOrder]
    forecasts: list
    targets: Optional[Dict[date, Dict[str, float]]]      # monthly_product_demand of the request
    qc_days: int
    notes: List[str] = field(default_factory=list)


def _month(day: date) -> date:
    return day.replace(day=1)


def _changed_order(order: SalesOrder, change) -> SalesOrder:
    update = {}
    if change.due_date is not None:
        update["due_date"] = change.due_date
    if change.tons is not None:
        update["tons"] = order.shipped_tons + change.tons
        if change.tons == 0:
            update["status"] = "closed" if order.shipped_tons else "cancelled"
    return order.model_copy(update=update)


def _change_orders(changes: PlanChanges, orders: List[SalesOrder], group_of: Dict[str, str], notes: List[str]):
    """The orders after the changes and, per product and month, the order tons that came or went."""
    wanted = {(c.order_no.casefold(), c.item_no): c for c in changes.order_changes}
    after, moved = [], defaultdict(float)
    for order in orders:
        key = (order.order_no.casefold(), order.item_no)
        if key not in wanted or order.status != "open":
            after.append(order)
            continue
        changed = _changed_order(order, wanted.pop(key))
        moved[order.material_no, _month(order.due_date)] -= order.tons
        if changed.status != "cancelled":
            moved[changed.material_no, _month(changed.due_date)] += changed.tons
        after.append(changed)
    for change in wanted.values():
        notes.append("Order %s/%d is no longer open: its change is left out" % (change.order_no, change.item_no))

    for i, new in enumerate(changes.new_orders, start=1):
        material = new.material_no.strip().upper()
        if material not in group_of:
            raise ChangeError("New order %d: %s is not an active product" % (i, material))
        after.append(SalesOrder(order_no="NEW-%d" % i, item_no=1, material_no=material, tons=new.tons,
                                shipped_tons=0.0, due_date=new.due_date, status="open", ship_to=new.ship_to))
        moved[material, _month(new.due_date)] += new.tons
    return after, moved


def apply_to_records(changes: PlanChanges, products, records: PlanRecords) -> PlanRecords:
    """The records as they would be with the changes; the ones passed in stay as they are."""
    group_of = {p.material_no: p.group_code for p in products if p.is_active}
    notes = list(records.notes)
    orders, moved = _change_orders(changes, records.orders, group_of, notes)

    moved_in_group = defaultdict(float)
    for (material, month), tons in moved.items():
        moved_in_group[group_of.get(material), month] += tons
    forecasts = [f.model_copy(update={"tons": max(0.0, f.tons + moved_in_group.get((f.group_code, f.forecast_month), 0.0))})
                 for f in records.forecasts]
    targets = None
    if records.targets is not None:
        targets = {month: dict(tons) for month, tons in records.targets.items()}
        for (material, month), tons in moved.items():
            if material in targets.get(month, {}):
                targets[month][material] = max(0.0, targets[month][material] + tons)

    for change in changes.demand:
        if change.group is not None and change.group not in group_of.values():
            raise ChangeError("Demand change: no active product in group %s" % change.group)
        factor = 1.0 + change.pct / 100.0
        for f in forecasts:
            if change.group in (None, f.group_code):
                f.tons *= factor
        for tons in (targets or {}).values():
            for material in tons:
                if change.group in (None, group_of.get(material)):
                    tons[material] *= factor
    if changes.demand and targets:
        ordered = defaultdict(float)
        for order in orders:
            if order.status != "cancelled":
                ordered[order.material_no, _month(order.due_date)] += order.tons
        for month, tons in targets.items():
            for material in tons:
                tons[material] = max(tons[material], ordered[material, month])

    qc_days = records.qc_days if changes.qc_days is None else changes.qc_days
    slower = timedelta(days=qc_days - records.qc_days)
    lots = [lot.model_copy(update={"release_date": max(lot.produced_date, lot.release_date + slower)})
            if lot.status == "in_qc" else lot for lot in records.lots]
    return PlanRecords(lots, orders, forecasts, targets, qc_days, notes)


# ----------------------------------------------------------------------------
# the plant: stops and butadiene
# ----------------------------------------------------------------------------
def stopped_days(changes: Optional[PlanChanges], dates: List[date]) -> Dict[str, List[bool]]:
    """Per reactor pair, the days on which it cannot run."""
    stops = changes.plant_stops if changes else []
    return {pair: [any(stop.pair in (None, pair) and stop.start <= day < stop.start + timedelta(days=stop.days)
                       for stop in stops) for day in dates]
            for pair in PAIRS}


def _arrivals(supply, dates: List[date]) -> List[float]:
    """Butadiene tons that become available on each day; day 0 holds the stock and anything due earlier."""
    arrived = [0.0] * len(dates)
    arrived[0] = supply.stock_tons
    for delivery in supply.deliveries:
        if delivery.date <= dates[-1]:
            arrived[max(0, (delivery.date - dates[0]).days)] += delivery.tons
    return arrived


def rubber_supply(changes: Optional[PlanChanges], dates: List[date], tons_per_ton: float) -> Optional[List[int]]:
    """Tons of rubber the butadiene arriving on each day is enough for; None when it never runs short."""
    if changes is None or changes.butadiene is None:
        return None
    total, out = 0.0, []
    for tons in _arrivals(changes.butadiene, dates):
        before = int(total / tons_per_ton + 1e-6)
        total += tons
        out.append(int(total / tons_per_ton + 1e-6) - before)
    return out


def disruption_report(changes: Optional[PlanChanges], dates: List[date], tons_per_ton: float,
                      stopped: Dict[str, List[bool]], undisturbed, possible, made: List[int]) -> Optional[dict]:
    """What stops and missing butadiene cost the schedule; None without either change.

    `undisturbed` and `possible` are the day outputs (allocation.DayOutput)
    without and with the stops; `made` are the tons actually made.
    """
    if changes is None or not (changes.plant_stops or changes.butadiene):
        return None
    down = [any(flags) for flags in zip(*stopped.values())]
    out = {"stopped_tons": sum(full.tons - left.tons for full, left, is_down in zip(undisturbed, possible, down) if is_down),
           "butadiene": None}
    if changes.butadiene is not None:
        level, rows = 0.0, []
        for day, arrived, limit, tons in zip(dates, _arrivals(changes.butadiene, dates), possible, made):
            level += arrived - tons * tons_per_ton
            rows.append({"iso": day.isoformat(), "arrived": round(arrived, 1), "used": round(tons * tons_per_ton, 1),
                         "level": round(max(0.0, level), 1), "short_tons": limit.tons - tons})
        out["butadiene"] = {
            "tons_per_ton": tons_per_ton,
            "days": rows,
            "short_tons": sum(row["short_tons"] for row in rows),
            "first_short_day": next((row["iso"] for row in rows if row["short_tons"] > 0), None),
        }
    return out


def checks(report: Optional[dict]) -> List[dict]:
    """Constraint-check lines for the disruption report."""
    if report is None:
        return []
    out = []
    if report["stopped_tons"]:
        out.append({"level": "warn", "text": "The plant stop costs %d t of output" % report["stopped_tons"]})
    tank = report["butadiene"]
    if tank and tank["short_tons"]:
        out.append({"level": "warn", "text": "Butadiene runs short from %s: %d t cannot be made"
                    % (tank["first_short_day"], tank["short_tons"])})
    elif tank:
        out.append({"level": "ok", "text": "Butadiene lasts for the whole plan"})
    return out
