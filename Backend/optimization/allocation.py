"""Which product to make on each day of a schedule that is already fixed.

A schedule says how many tons of a product GROUP the plant can make each day.
Which product of the group runs is free, so this picks the products that serve
the requirement tiers of optimization.planning best: a ton an order is waiting
for goes first, then the minimum stock, the forecast and the look-ahead, with
the solver's own weights. On a changeover day it also picks how the day is
shared between the outgoing and the incoming group.

Tons of one product are interchangeable, so this is a transportation problem
(days -> needs) that min-cost flow solves exactly, in milliseconds. A plan
edited by hand is therefore judged like the solver's: opened without a change
it scores the same, and every difference shown afterwards comes from the edit.
"""

from dataclasses import dataclass
from typing import Dict, List, NamedTuple, Optional, Tuple

import numpy as np

from optimization.planning import (
    W_BELOW_MIN, W_FORECAST, W_LATE, W_LOOKAHEAD, W_OUTPUT, PlanInputs, ProductInput, stock_without_output, whole_tons,
)


class DayOutput(NamedTuple):
    """What one day can make: at most `tons` in total and `limits[group]` per group."""

    tons: int
    limits: Dict[str, int]                # two groups on a changeover day, the incoming one last


def day_outputs(mains: List[str], available: List[bool], caps: Dict[str, int],
                transitions: Dict[Tuple[str, str], int]) -> List[DayOutput]:
    """What each day of a schedule can make: the grade's capacity, or on a
    changeover day the pair ceiling shared by the outgoing and the incoming
    grade (which makes at least 1 t, as in the solver)."""
    out = []
    for d, grade in enumerate(mains):
        before = mains[d - 1] if d else grade
        if not available[d]:
            out.append(DayOutput(0, {grade: 0}))
        elif before == grade:
            out.append(DayOutput(caps[grade], {grade: caps[grade]}))
        else:
            ceiling = transitions.get((before, grade), caps[grade])
            out.append(DayOutput(ceiling, {before: min(caps[before], ceiling - 1), grade: caps[grade]}))
    return out


@dataclass
class Need:
    """Tons of one product that are all waited for on the same days."""

    material_no: str
    group: str
    tons: int
    by_day: np.ndarray                    # penalty per ton when it is made on day 0..H-1
    never: int                            # penalty per ton when it is not made at all
    first_day: int                        # the day it is first missed


def needs_of(product: ProductInput, horizon: int, qc_days: int) -> List[Need]:
    """The product's requirement curve cut into needs, with the penalties of planning.attach()."""
    base = stock_without_output(product, horizon)
    minimum = whole_tons(product.min_stock)
    late = np.array([max(0, whole_tons(-level)) for level in base])
    below = np.array([max(0, minimum - whole_tons(level)) if minimum > 0 else 0 for level in base])
    forecast, expected = [], 0.0
    for deadline in sorted(product.expected):
        expected += product.expected[deadline]
        forecast.append((deadline, whole_tons(expected + product.min_stock - base[deadline])))
    lookahead = whole_tons(expected + product.lookahead + product.min_stock - base[-1]) if product.lookahead > 0 else 0

    levels = {int(v) for v in (*late, *below, *(tons for _, tons in forecast), lookahead) if v > 0}
    in_stock_after = np.minimum(np.arange(horizon) + qc_days, horizon)      # days missed when made on day d
    needs, reached = [], 0
    for level in sorted(levels):
        per_day = np.where(late >= level, W_LATE, np.where(below >= level, W_BELOW_MIN, 0))
        missed = np.concatenate(([0], np.cumsum(per_day)))
        by_day = missed[in_stock_after]
        never = int(missed[-1])
        deadlines = [deadline for deadline, tons in forecast if tons >= level]
        for deadline in deadlines:
            by_day = by_day + W_FORECAST * (np.arange(horizon) > deadline)
            never += W_FORECAST
        if lookahead >= level:
            never += W_LOOKAHEAD
        waiting = np.flatnonzero(per_day)
        first = min([int(waiting[0])] if len(waiting) else deadlines[:1] or [horizon - 1])
        needs.append(Need(product.material_no, product.group, level - reached, by_day, never, first))
        reached = level
    return needs


def _split_by_share(tons: int, members: List[ProductInput]) -> Dict[str, int]:
    """Whole tons over the products by order share, largest remainder first."""
    if not members:
        return {}                       # a group without products in the product master
    ideal = [(tons * p.share, p.material_no) for p in members]
    whole = {material: int(value) for value, material in ideal}
    left = tons - sum(whole.values())
    by_remainder = sorted(ideal, key=lambda item: (-(item[0] - whole[item[1]]), item[1]))
    for k in range(left):
        whole[by_remainder[k % len(by_remainder)][1]] += 1
    return whole


def allocate(inputs: PlanInputs, days: List[DayOutput], supply: Optional[List[int]] = None,
             ) -> Tuple[List[Dict[str, int]], Dict[str, List[int]]]:
    """(tons per group for each day, tons per day for each product).

    `supply` limits the output: the tons of rubber the butadiene arriving on
    each day is enough for. What is not used stays in the tanks.
    """
    H = len(days)
    members = inputs.by_group()
    needs = [need for p in inputs.products for need in needs_of(p, H, inputs.qc_days)]
    served, made = _serve(needs, days, supply)

    alloc = {p.material_no: [0] * H for p in inputs.products}
    per_group = [dict.fromkeys(day.limits, 0) for day in days]
    for need, day, tons in served:
        alloc[need.material_no][day] += tons
        per_group[day][need.group] += tons
    for d, day in enumerate(days):
        spare = made[d] - sum(per_group[d].values())
        for group in reversed(day.limits):                  # the incoming group first
            extra = min(spare, day.limits[group] - per_group[d][group])
            if extra <= 0:
                continue
            spare -= extra
            per_group[d][group] += extra
            for material, tons in _split_by_share(extra, members.get(group, [])).items():
                alloc[material][d] += tons
    return per_group, alloc


def _run_until_dry(days: List[DayOutput], supply: Optional[List[int]]) -> List[int]:
    """Tons made per day when the plant runs at full rate as long as there is butadiene."""
    if supply is None:
        return [day.tons for day in days]
    made, level = [], 0
    for day, arrived in zip(days, supply):
        level += arrived
        made.append(min(level, day.tons))
        level -= made[-1]
    return made


def cut_to_supply(days: List[DayOutput], supply: List[int]) -> List[DayOutput]:
    """What each day can make when nobody saves butadiene: full rate until the tanks are empty."""
    return [DayOutput(tons, {group: min(limit, tons) for group, limit in day.limits.items()})
            for day, tons in zip(days, _run_until_dry(days, supply))]


def _serve(needs: List[Need], days: List[DayOutput], supply: Optional[List[int]],
           ) -> Tuple[List[Tuple[Need, int, int]], List[int]]:
    """The cheapest way to serve the needs, as (need, day it is made, tons), and the tons made per day."""
    try:
        from ortools.graph.python import min_cost_flow
    except ImportError:         # like the solver, the evaluator works without it: all output by order share
        return [], _run_until_dry(days, supply)
    if not needs:
        return [], _run_until_dry(days, supply)

    H = len(days)
    # equal penalties: what is needed first is made first, which leaves slack when something slips
    tie_scale = 8 * (H + 1) * (H + 1)

    # nodes: the days, one slot per day and group, the needs, `unmade`, `spare` and the tank per day
    slots = [(d, group, limit) for d, day in enumerate(days) for group, limit in day.limits.items()
             if limit > 0 and day.tons > 0]
    first_need = H + len(slots)
    unmade = first_need + len(needs)
    spare = unmade + 1
    tank = spare + 1 + np.arange(H)
    slots_of: Dict[str, List[Tuple[int, int]]] = {}
    for i, (d, group, _) in enumerate(slots):
        slots_of.setdefault(group, []).append((d, H + i))

    tails, heads, capacities, costs = [], [], [], []

    def arcs(tail, head, capacity, cost):
        """Add arcs and return the positions of the first one and the one after the last."""
        first = sum(len(added) for added in tails)
        size = max(np.size(tail), np.size(head))
        for column, values in ((tails, tail), (heads, head), (capacities, capacity), (costs, cost)):
            column.append(np.broadcast_to(np.asarray(values, dtype=np.int64), size))
        return first, first + size

    total_need = sum(need.tons for need in needs)
    day_tons = [day.tons for day in days]
    output = day_tons if supply is None else supply
    arcs(np.arange(H), spare, day_tons, np.arange(H))                      # made, but nothing waits for it
    arcs(unmade, spare, total_need, 0)
    if supply is not None:
        run = arcs(tank, np.arange(H), day_tons, 0)
        arcs(tank[:-1], tank[1:], sum(supply), 0)
        arcs(tank[-1:], spare, sum(supply), W_OUTPUT * tie_scale)          # rather made than left in the tanks
    if slots:
        arcs([d for d, _, _ in slots], H + np.arange(len(slots)), [limit for _, _, limit in slots], 0)
    first_arc = []
    for i, need in enumerate(needs):
        made_on = slots_of.get(need.group)
        if made_on:
            on_day, nodes = np.array(made_on, dtype=np.int64).T
            order = on_day * (H - need.first_day)
            first_arc.append(arcs(nodes, first_need + i, need.tons, need.by_day[on_day] * tie_scale + order)[0])
        else:
            first_arc.append(None)
        arcs(unmade, first_need + i, need.tons, need.never * tie_scale + H * (H + 1))

    flow = min_cost_flow.SimpleMinCostFlow()
    arc_ids = flow.add_arcs_with_capacity_and_unit_cost(*(np.concatenate(c) for c in (tails, heads, capacities, costs)))
    balance = np.zeros(spare + 1 + H, dtype=np.int64)
    balance[tank if supply is not None else np.arange(H)] = output
    balance[first_need:unmade] = [-need.tons for need in needs]
    balance[unmade] = total_need
    balance[spare] = -sum(output)
    flow.set_nodes_supplies(np.arange(len(balance)), balance)
    status = flow.solve()
    if status != flow.OPTIMAL:
        raise RuntimeError("could not share the schedule's output over its products (%s)" % status)

    flows = flow.flows(arc_ids)
    served = []
    for need, start in zip(needs, first_arc):
        for (d, _), tons in zip(slots_of.get(need.group, []), flows[start:] if start is not None else ()):
            if tons > 0:
                served.append((need, d, int(tons)))
    made = day_tons if supply is None else [int(tons) for tons in flows[run[0]:run[1]]]
    return served, made
