"""What-if changes (optimization/changes.py): the planning records with moved
orders, other demand or slower QC, and a plant that stops or runs out of
butadiene. Both planners must treat a change the same way."""

from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient
from ortools.sat.python import cp_model
from test_planning_optimizer import START, build, order, product, snapshot, solve_with

import main
from optimization import changes, engine, manual
from optimization.changes import ChangeError, PlanRecords, apply_to_records
from optimization.schemas import EvaluateRequest, PlanChanges
from planning_data.records import Forecast, QcLot

client = TestClient(main.app)
NOV, DEC = date(2026, 11, 1), date(2026, 12, 1)


def day(offset):
    return START + timedelta(days=offset)


def forecast(tons, month=NOV, group="BR150", source="engine"):
    return Forecast(group_code=group, forecast_month=month, source=source, tons=tons)


def changed(orders=(), forecasts=(), targets=None, lots=(), products=None, **what):
    records = PlanRecords(list(lots), list(orders), list(forecasts), targets, 5)
    return apply_to_records(PlanChanges.model_validate(what), products or [product("A"), product("B"), product("L", "BR150L")], records)


# ----------------------------------------------------------------------------
# orders, demand and QC
# ----------------------------------------------------------------------------
def test_a_moved_order_takes_its_tons_to_the_new_month():
    orders = [order("1", "A", 100, date(2026, 11, 20))]
    targets = {NOV: {"A": 250.0, "B": 80.0}, DEC: {"A": 40.0}}
    after = changed(orders, [forecast(500), forecast(300, DEC)], targets,
                    order_changes=[{"order_no": "1", "item_no": 10, "due_date": "2026-12-03"}])
    assert after.orders[0].due_date == date(2026, 12, 3)
    assert after.targets == {NOV: {"A": 150.0, "B": 80.0}, DEC: {"A": 140.0}}      # 150 t not ordered yet, as before
    assert [f.tons for f in after.forecasts] == [400, 400]
    assert orders[0].due_date == date(2026, 11, 20) and targets[NOV]["A"] == 250.0   # the originals are untouched


def test_a_resized_and_a_cancelled_order():
    orders = [order("1", "A", 100, date(2026, 11, 20), shipped=30), order("2", "A", 60, date(2026, 11, 21))]
    after = changed(orders, targets={NOV: {"A": 200.0}}, order_changes=[
        {"order_no": "1", "item_no": 10, "tons": 120}, {"order_no": "2", "item_no": 10, "tons": 0}])
    assert [(o.status, o.open_tons) for o in after.orders] == [("open", 120), ("cancelled", 0)]
    assert after.targets == {NOV: {"A": 190.0}}                                       # + 50 - 60


def test_a_new_order_comes_on_top_of_the_demand():
    after = changed(forecasts=[forecast(500)], targets={NOV: {"A": 200.0}},
                    new_orders=[{"material_no": "a", "tons": 90, "due_date": "2026-11-25", "ship_to": "50001"}])
    assert [(o.order_no, o.material_no, o.open_tons, o.ship_to) for o in after.orders] == [("NEW-1", "A", 90, "50001")]
    assert after.targets == {NOV: {"A": 290.0}} and after.forecasts[0].tons == 590
    with pytest.raises(ChangeError, match="New order 1: X is not an active product"):
        changed(new_orders=[{"material_no": "X", "tons": 90, "due_date": "2026-11-25"}])


def test_an_order_that_has_shipped_since_is_left_out_with_a_note():
    after = changed([order("1", "A", 100, date(2026, 11, 20), shipped=100, status="closed")],
                    order_changes=[{"order_no": "1", "item_no": 10, "tons": 50}, {"order_no": "9", "item_no": 1, "tons": 5}])
    assert after.orders[0].tons == 100
    assert after.notes == ["Order 1/10 is no longer open: its change is left out",
                           "Order 9/1 is no longer open: its change is left out"]


def test_demand_changes_scale_the_month_but_never_below_its_orders():
    orders = [order("1", "A", 100, date(2026, 11, 20))]
    targets = {NOV: {"A": 200.0, "L": 50.0}}
    more = changed(orders, [forecast(400), forecast(60, group="BR150L")], targets, demand=[{"pct": 10}])
    assert more.targets == {NOV: {"A": pytest.approx(220), "L": pytest.approx(55)}}
    assert [f.tons for f in more.forecasts] == [pytest.approx(440), pytest.approx(66)]
    less = changed(orders, targets=targets, demand=[{"pct": -80, "group": "BR150"}])
    assert less.targets == {NOV: {"A": 100.0, "L": 50.0}}
    with pytest.raises(ChangeError, match="no active product in group VCR412"):
        changed(demand=[{"pct": 10, "group": "VCR412"}])


def test_slower_qc_also_holds_the_lots_already_waiting():
    lots = [QcLot(lot_no=str(i), material_no="A", tons=10, produced_date=day(-3), release_date=day(2), status=status)
            for i, status in enumerate(("in_qc", "released"))]
    after = changed(lots=lots, qc_days=8)
    assert after.qc_days == 8
    assert [lot.release_date for lot in after.lots] == [day(5), day(2)]
    assert changed(lots=lots, qc_days=0).lots[0].release_date == day(-3)               # not before it was made


# ----------------------------------------------------------------------------
# a plant stop and butadiene, in both planners
# ----------------------------------------------------------------------------
def orders_every_third_day(tons=300):
    return [order(str(i), "A", tons, day(3 * i + 6)) for i in range(5)]


def solve_and_evaluate(monkeypatch, inputs, what, **request):
    solved = solve_with(monkeypatch, inputs, horizon_days=inputs.horizon, changes=what, **request)
    body = {"start_date": START.isoformat(), "horizon_days": inputs.horizon, "use_planning_data": True,
            "changes": what, **request, **manual.draft_from_result(solved)}
    return solved, manual.evaluate(EvaluateRequest.model_validate(body).model_dump())


def tons_per_day(plan):
    return [sum(p["tons"] for p in d["parts"]) for d in plan["days"]]


def same_plan(solved, evaluated):
    assert evaluated["conflicts"] == 0, [c for c in evaluated["checks"] if c["level"] == "conflict"]
    assert evaluated["planning"] == solved["planning"]
    assert evaluated["disruptions"] == solved["disruptions"]
    for a, b in zip(solved["days"], evaluated["days"]):
        assert (a["parts"], a["p1"], a["p2"], a["rx"]) == (b["parts"], b["p1"], b["p2"], b["rx"])


def test_a_plant_stop_makes_nothing_and_keeps_the_reactors_young(monkeypatch):
    inputs = build([product("A")], snapshot(START), orders=orders_every_third_day(), horizon=14)
    what = {"plant_stops": [{"start": day(3).isoformat(), "days": 4}]}
    solved, evaluated = solve_and_evaluate(monkeypatch, inputs, what)
    for plan in (solved, evaluated):
        assert tons_per_day(plan)[3:7] == [0] * 4 and min(tons_per_day(plan)[:3]) > 0
        assert {(d["p1"], d["p2"]) for d in plan["days"][3:7]} <= {("stop", "stop"), ("stop", "clean"), ("clean", "stop")}
        assert "Plant stopped" in plan["days"][3]["note"]
        assert plan["disruptions"] == {"stopped_tons": 4 * 230, "butadiene": None}
        assert "The plant stop costs 920 t of output" in [c["text"] for c in plan["checks"]]
    same_plan(solved, evaluated)


def test_when_one_pair_stops_the_other_takes_over(monkeypatch):
    inputs = build([product("A")], snapshot(START), orders=orders_every_third_day(), horizon=14)
    what = {"plant_stops": [{"start": day(0).isoformat(), "days": 5, "pair": "RX1-2"}]}
    solved, evaluated = solve_and_evaluate(monkeypatch, inputs, what, initial={"rx12_age": 10})
    assert [d["rx"] for d in solved["days"][:5]] == ["RX3-4"] * 5
    assert solved["disruptions"]["stopped_tons"] == 0
    same_plan(solved, evaluated)


def test_vcr_waits_for_all_four_reactors():
    # A VCR plan that is kept while one pair is down: no output, no cleaning, no reactor day
    body = {"start_date": START.isoformat(), "horizon_days": 14, "use_planning_data": True,
            "initial": {"grade": "VCR412", "remain_days": 2, "rx12_age": 5, "rx34_age": 5},
            "campaigns": [{"grade": "VCR412", "days": 14}],
            "changes": {"plant_stops": [{"start": day(2).isoformat(), "days": 3, "pair": "RX3-4"}]}}
    plan = manual.evaluate(EvaluateRequest.model_validate(body).model_dump())
    assert tons_per_day(plan)[2:5] == [0, 0, 0] and plan["disruptions"]["stopped_tons"] == 690
    assert [(d["p1"], d["p2"]) for d in plan["days"][2:5]] == [("idle", "stop")] * 3
    assert "age at plan end: 16 days" in plan["pair_notes"]["RX1-2"]


def test_late_butadiene_cuts_the_output(monkeypatch):
    inputs = build([product("A"), product("L", "BR150L")], snapshot(START), horizon=14,
                   orders=orders_every_third_day() + [order("9", "L", 200, day(13))])
    what = {"butadiene": {"stock_tons": 1000, "deliveries": [{"date": day(9).isoformat(), "tons": 700.5}]}}
    solved, evaluated = solve_and_evaluate(monkeypatch, inputs, what)
    tank = solved["disruptions"]["butadiene"]
    assert sum(tons_per_day(solved)[:9]) == 1000 and sum(tons_per_day(solved)) == 1700
    assert min(row["level"] for row in tank["days"]) >= 0 and tank["days"][-1]["level"] == 0.5
    assert tank["days"][9]["arrived"] == 700.5
    assert tank["short_tons"] > 1000 and tank["first_short_day"] <= day(8).isoformat()
    assert any(c["text"].startswith("Butadiene runs short from") for c in solved["checks"])
    same_plan(solved, evaluated)


def test_a_plant_nobody_warned_runs_until_the_tanks_are_empty(monkeypatch):
    """Saving butadiene is a decision; without it the shortage hits whatever runs when the tanks are empty."""
    inputs = build([product("A"), product("L", "BR150L")], snapshot(START), horizon=14, orders=[order("1", "L", 1000, day(13))])
    supply = {"stock_tons": 1000, "deliveries": [{"date": day(9).isoformat(), "tons": 700}]}
    draft = {"campaigns": [{"grade": "BR150", "days": 5}, {"grade": "BR150L", "days": 9}],
             "start_date": START.isoformat(), "horizon_days": 14, "use_planning_data": True}
    solve_with(monkeypatch, inputs, horizon_days=14)                # the planners now read these inputs
    warned, surprised = (
        manual.evaluate(EvaluateRequest.model_validate({**draft, "changes": {"butadiene": {**supply, **how}}}).model_dump())
        for how in ({}, {"run_until_empty": True}))

    made = tons_per_day(surprised)
    full = tons_per_day(manual.evaluate(EvaluateRequest.model_validate(draft).model_dump()))
    assert made[:4] == full[:4] and sum(made[:9]) == 1000 and made[6:9] == [0, 0, 0]
    tank = surprised["disruptions"]["butadiene"]
    assert tank["first_short_day"] == next(d["iso"] for d, tons, usual in zip(surprised["days"], made, full) if tons < usual)
    assert [row["level"] for row in tank["days"]][5:9] == [0, 0, 0, 0]
    # knowing it, the plant spares the BR150 nobody waits for and serves the BR150L order better
    late = [plan["planning"]["kpis"]["late_ton_days"] for plan in (warned, surprised)]
    made_l = [sum(p["tons"] for d in plan["days"] for p in d["parts"] if p["grade"] == "BR150L") for plan in (warned, surprised)]
    assert made_l[0] > made_l[1] and late[0] <= late[1]


def test_enough_butadiene_changes_nothing(monkeypatch):
    inputs = build([product("A")], snapshot(START), orders=orders_every_third_day(), horizon=14)
    plain = solve_with(monkeypatch, inputs, horizon_days=14)
    solved, evaluated = solve_and_evaluate(monkeypatch, inputs, {"butadiene": {"stock_tons": 9999}})
    assert solved["planning"]["kpis"] == plain["planning"]["kpis"]
    assert solved["kpis"]["total_tons"] == plain["kpis"]["total_tons"]
    assert solved["disruptions"]["butadiene"]["first_short_day"] is None
    same_plan(solved, evaluated)


def test_the_kept_plan_is_never_better_than_the_new_one(monkeypatch):
    inputs = build([product("A"), product("B", "BR150B"), product("L", "BR150L")], snapshot(START), horizon=21, orders=[
        order(str(i), "ABL"[i % 3], 130 + 17 * i, day(5 + i)) for i in range(12)])
    before = solve_with(monkeypatch, inputs, horizon_days=21)
    draft = manual.draft_from_result(before)
    what = {"plant_stops": [{"start": day(6).isoformat(), "days": 3}]}
    kept = manual.evaluate(EvaluateRequest.model_validate({
        "start_date": START.isoformat(), "horizon_days": 21, "use_planning_data": True, "changes": what, **draft}).model_dump())
    new = solve_with(monkeypatch, inputs, horizon_days=21, changes=what, start_from=draft["campaigns"])
    late = [plan["planning"]["kpis"]["late_ton_days"] for plan in (before, new, kept)]
    assert late[0] <= late[1] <= late[2] and late[0] < late[2]


@pytest.mark.parametrize("schedule, allowed", [([0, 0, 1, 1], True), ([0, 1, 0, 1], False)])
def test_a_known_schedule_becomes_the_first_solution(schedule, allowed):
    m = cp_model.CpModel()
    grades = [[m.NewBoolVar("d%d_g%d" % (d, g)) for g in range(2)] for d in range(4)]
    for d in grades:
        m.AddExactlyOne(d)
    m.Add(grades[1][0] == 1)
    tons = m.NewIntVar(0, 10, "tons")
    m.Add(tons <= 5 + sum(d[1] for d in grades))
    m.Maximize(tons)
    engine._begin_with(m, grades, schedule, workers=1, limit_s=5)
    hint = dict(zip(m.Proto().solution_hint.vars, m.Proto().solution_hint.values))
    assert [hint[d[1].Index()] for d in grades] == schedule                 # a hint either way
    assert hint.get(tons.Index()) == (7 if allowed else None)               # and, where it holds, a whole solution


def test_a_schedule_the_rules_forbid_does_not_stop_the_planner(monkeypatch):
    inputs = build([product("A")], snapshot(START), orders=orders_every_third_day(), horizon=14)
    solve_with(monkeypatch, inputs, horizon_days=14,
               start_from=[{"grade": "BR150", "days": 7}, {"grade": "VCR617", "days": 7}])


# ----------------------------------------------------------------------------
# API
# ----------------------------------------------------------------------------
BODY = {"start_date": "2026-11-09", "horizon_days": 14, "use_planning_data": True, "time_limit_s": 10}


def test_the_api_plans_with_changes_and_keeps_the_stored_orders():
    stored = client.get("/api/v1/sales-orders?status=open").json()
    first = stored[0]
    changes_ = {"order_changes": [{"order_no": first["order_no"], "item_no": first["item_no"], "tons": 0}],
                "new_orders": [{"material_no": first["material_no"], "tons": 40, "due_date": "2026-11-20"}]}
    draft = {"campaigns": [{"grade": "BR150", "days": 14}], "changes": changes_}
    res = client.post("/api/v1/optimize/evaluate", json={**BODY, **draft})
    assert res.status_code == 200, res.text
    listed = {o["order_no"] for o in res.json()["planning"]["orders"]}
    assert "NEW-1" in listed and first["order_no"] not in listed
    assert client.get("/api/v1/sales-orders?status=open").json() == stored


@pytest.mark.parametrize("extra, status", [
    ({"changes": {"new_orders": [{"material_no": "X", "tons": 1, "due_date": "2026-11-20"}]}}, 422),
    ({"changes": {"strike": True}}, 422),
    ({"changes": {"qc_days": 3}, "use_planning_data": False}, 422),
])
def test_a_change_that_makes_no_sense_is_refused(extra, status):
    draft = {"campaigns": [{"grade": "BR150", "days": 14}]}
    assert client.post("/api/v1/optimize/evaluate", json={**BODY, **draft, **extra}).status_code == status
    assert client.post("/api/v1/optimize", json={**BODY, **extra}).status_code == status


def test_a_schedule_to_start_from_has_to_fill_the_plan():
    res = client.post("/api/v1/optimize", json={**BODY, "start_from": [{"grade": "BR150", "days": 10}]})
    assert (res.status_code, res.json()["detail"]) == (400, "campaign days add up to 10 but the horizon is 14 days")


def test_a_plan_without_changes_reports_no_disruption():
    assert changes.disruption_report(None, [], 1.0, {}, [], [], []) is None
    assert changes.changes_of({"changes": None}) is None
    assert changes.checks(None) == []
    assert engine._load_config()["butadiene"]["tons_per_ton"] > 0
