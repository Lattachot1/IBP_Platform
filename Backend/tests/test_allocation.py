"""Sharing a fixed schedule's output over the products (optimization/allocation.py).

The rule: a plan opened for editing without a change keeps the solver's
figures, so every difference on the page comes from the edit.
"""

from datetime import date, timedelta

from test_planning_optimizer import START, build, order, product, snapshot, solve_with

from optimization import manual
from optimization.allocation import DayOutput, allocate, day_outputs
from planning_data.records import Forecast

CAPS = {"BR150": 100, "BR150B": 80}


def run(inputs, days):
    per_group, tons = allocate(inputs, days)
    for day, made, d in zip(days, per_group, range(len(days))):
        assert sum(made.values()) <= day.tons
        assert all(made[g] <= limit for g, limit in day.limits.items())
        for group, members in inputs.by_group().items():
            assert sum(tons[p.material_no][d] for p in members) == made.get(group, 0)
    return per_group, tons


def every_day(tons, horizon=14, group="BR150"):
    return [DayOutput(tons, {group: tons})] * horizon


def test_output_goes_to_the_order_due_first_not_to_the_order_share():
    # B carries most of the order tons, but only A's order can still be on time
    inputs = build([product("A"), product("B")], snapshot(START, A=0), horizon=14, orders=[
        order("1", "A", 100, START + timedelta(days=5)), order("2", "B", 900, START + timedelta(days=13))])
    _, tons = run(inputs, every_day(100))
    assert tons["A"][0] == 100
    assert sum(tons["A"][:6]) == 100 and tons["B"][1] == 100


def test_an_order_beats_minimum_stock_and_the_forecast():
    inputs = build([product("A"), product("B", minimum=500)], snapshot(START), horizon=14,
                   orders=[order("1", "A", 300, START + timedelta(days=7))],
                   forecasts=[Forecast(group_code="BR150", forecast_month=date(2026, 11, 1), source="engine", tons=2000)])
    _, tons = run(inputs, every_day(100))
    assert sum(tons["A"][:3]) == 300


def test_output_nothing_waits_for_is_shared_by_order_share():
    inputs = build([product("A"), product("B")], snapshot(START, A=300, B=100), horizon=14, orders=[
        order("1", "A", 300, START + timedelta(days=3)), order("2", "B", 100, START + timedelta(days=3))])
    _, tons = run(inputs, every_day(100))
    assert sum(tons["A"]) == 3 * sum(tons["B"]) == 1050


def test_a_changeover_day_serves_the_waiting_group_first():
    mains = ["BR150"] * 2 + ["BR150B"] * 12
    days = day_outputs(mains, [True] * 14, CAPS, {("BR150", "BR150B"): 70})
    assert days[2] == DayOutput(70, {"BR150": 69, "BR150B": 80})
    late = [order("1", "A", 250, START + timedelta(days=6))]
    inputs = build([product("A"), product("B", "BR150B")], snapshot(START), orders=late, horizon=14)
    per_group, _ = run(inputs, days)
    assert per_group[2] == {"BR150": 50, "BR150B": 20}          # 200 t on the first two days, 50 t still missing
    per_group, _ = run(build([product("A"), product("B", "BR150B")], snapshot(START), horizon=14), days)
    assert per_group[2] == {"BR150": 0, "BR150B": 70}


def test_a_group_without_products_still_runs():
    per_group, tons = run(build([product("A")], snapshot(START), horizon=7), every_day(80, 7, "BR150B"))
    assert per_group == [{"BR150B": 80}] * 7 and sum(tons["A"]) == 0


def test_a_day_without_reactors_makes_nothing():
    days = day_outputs(["BR150"] * 7, [True] * 3 + [False] * 4, CAPS, {})
    _, tons = run(build([product("A")], snapshot(START), horizon=7), days)
    assert tons["A"] == [100, 100, 100, 0, 0, 0, 0]


def test_an_unedited_plan_keeps_the_solvers_figures(monkeypatch):
    inputs = build(
        [product("A"), product("B"), product("C", "BR150B", minimum=60), product("D", "BR150L")],
        snapshot(START, A=80, B=10, C=20), horizon=21,
        orders=[order(str(i), "ABCD"[i % 4], 35 + 9 * i, START + timedelta(days=2 + i)) for i in range(16)],
        forecasts=[Forecast(group_code=g, forecast_month=date(2026, 11, 1), source="engine", tons=1500)
                   for g in ("BR150", "BR150B", "BR150L")])
    res = solve_with(monkeypatch, inputs, horizon_days=21)
    request = {"start_date": START.isoformat(), "horizon_days": 21, "use_planning_data": True}
    again = manual.evaluate({**request, **manual.draft_from_result(res)})
    assert again["planning"] == res["planning"]
    assert again["fulfillment"] == res["fulfillment"]
    assert [d["parts"] for d in again["days"]] == [d["parts"] for d in res["days"]]
    assert {k: v for k, v in again["kpis"].items() if k not in ("status", "solve_s")} \
        == {k: v for k, v in res["kpis"].items() if k not in ("status", "solve_s")}
