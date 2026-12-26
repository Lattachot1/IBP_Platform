"""Saved plans and the current plan: the store (file, memory, SQL) and the API,
which works a plan's figures out again every time it is opened."""

import json
from datetime import date, datetime

import pytest
from fastapi.testclient import TestClient
from test_products import FakeConnection, fake_db      # noqa: F401 - a fixture

import main
from planning_data import plans, store
from planning_data.plans import LocalPlanStore, NewPlan, PlanNotFound

client = TestClient(main.app)

REQUEST = {"start_date": "2026-11-09", "horizon_days": 14, "use_planning_data": True,
           "initial": {"grade": "BR150", "remain_days": 0, "rx12_age": 10, "rx34_age": 0}}
DRAFT = {"campaigns": [{"grade": "BR150", "days": 7}, {"grade": "BR150B", "days": 7}]}


@pytest.fixture(autouse=True)
def empty_store():
    plans.set_local_store(LocalPlanStore())
    yield
    plans.set_local_store(None)


def new(name, current=False):
    return NewPlan(name=name, request={}, draft={}, kpis={}, current=current)


def save(name="November", **extra):
    res = client.post("/api/v1/plans", json={"name": name, "request": REQUEST, "draft": DRAFT, **extra})
    assert res.status_code == 201, res.text
    return res.json()


# ----------------------------------------------------------------------------
# store
# ----------------------------------------------------------------------------
def test_one_plan_is_current_at_a_time():
    s = LocalPlanStore()
    assert s.current() is None
    first, second = s.add(new("a", current=True)), s.add(new("b", current=True))
    s.add(new("c"))
    assert [(p.name, p.current) for p in s.list()] == [("c", False), ("b", True), ("a", False)]
    s.make_current(first.plan_id)
    assert s.current().name == "a"
    with pytest.raises(PlanNotFound):
        s.make_current(99)
    with pytest.raises(plans.CurrentPlan):
        s.delete(first.plan_id)
    s.delete(second.plan_id)
    assert [p.name for p in s.list()] == ["c", "a"]


def test_plans_survive_a_restart(tmp_path):
    path = tmp_path / "store" / "plans.json"
    LocalPlanStore(path).add(new("kept", current=True))
    again = LocalPlanStore(path)
    assert again.current().name == "kept"
    assert again.add(new("next")).plan_id == 2


def test_an_unreadable_file_is_kept_aside(tmp_path):
    path = tmp_path / "plans.json"
    path.write_text("{broken", encoding="utf-8")
    assert LocalPlanStore(path).list() == []
    assert (tmp_path / "plans.unreadable.json").read_text(encoding="utf-8") == "{broken"


def test_old_plans_go_first_but_never_the_current_one(monkeypatch):
    monkeypatch.setattr(plans, "KEEP", 3)
    s = LocalPlanStore()
    s.add(new("current", current=True))
    for name in "abcd":
        s.add(new(name))
    assert [p.name for p in s.list()] == ["d", "c", "current"]


def test_the_database_keeps_plans_as_json(fake_db):       # noqa: F811
    row = {"PlanID": 7, "Name": "Dec", "Note": None, "RequestJson": json.dumps(REQUEST), "DraftJson": json.dumps(DRAFT),
           "KpisJson": "{}", "IsCurrent": True, "SavedAt": datetime(2026, 11, 5, 8), "SavedBy": "x"}
    conn = fake_db(FakeConnection(rows=[row]))
    saved = plans.get_store().add(NewPlan(name="Dec", request=REQUEST, draft=DRAFT, kpis={}, current=True))
    assert saved.plan_id == 7 and saved.request == REQUEST and saved.saved_at.tzinfo is not None
    statements = [sql.split()[0] for sql, _ in conn.executed]
    assert statements == ["UPDATE", "INSERT", "SELECT", "DELETE"] and conn.committed


# ----------------------------------------------------------------------------
# API
# ----------------------------------------------------------------------------
def test_before_the_first_plan_there_is_no_current_one():
    assert client.get("/api/v1/plans/current").json() == {"plan": None, "result": None, "problem": None}
    assert client.get("/api/v1/plans").json() == []


def test_a_saved_plan_opens_with_its_schedule_and_figures():
    saved = save(current=True, note="Agreed on Monday")
    opened = client.get("/api/v1/plans/current").json()
    assert opened["plan"] == saved and opened["problem"] is None
    assert [d["main_grade"] for d in opened["result"]["days"]] == ["BR150"] * 7 + ["BR150B"] * 7
    figures = opened["result"]["planning"]["kpis"]
    assert {key: saved["kpis"][key] for key in figures} == figures
    assert saved["kpis"]["changeover_days"] == 1 and saved["kpis"]["conflicts"] == opened["result"]["conflicts"]


def test_figures_follow_the_orders_after_a_plan_was_saved(monkeypatch):
    # an order grows past the demand target of the saved plan: the plan still opens, with the new tons
    fresh = store.MemoryPlanningStore()
    source = store.get_store()
    fresh.upsert_sales_orders(source.sales_orders())
    monkeypatch.setattr(store, "get_store", lambda: fresh)
    order = next(o for o in fresh.sales_orders("open") if date(2026, 11, 12) <= o.due_date <= date(2026, 11, 22))
    in_november = [o for o in fresh.sales_orders(due_from=date(2026, 11, 1), due_to=date(2026, 11, 30))
                   if o.material_no == order.material_no and o.status != "cancelled"]
    targets = {"2026-11-01": {order.material_no: sum(o.tons for o in in_november), "GONE": 10}}
    saved = save(current=True, request={**REQUEST, "monthly_product_demand": targets})
    fresh.update_sales_order(order.order_no, order.item_no, {"tons": order.tons + 50})
    opened = client.get("/api/v1/plans/current").json()
    assert opened["plan"]["plan_id"] == saved["plan_id"] and opened["problem"] is None
    now = next(o for o in opened["result"]["planning"]["orders"]
               if (o["order_no"], o["item_no"]) == (order.order_no, order.item_no))
    assert now["open_tons"] == pytest.approx(order.open_tons + 50)
    assert "No longer planned (inactive products): GONE" in opened["result"]["planning"]["warnings"]


def test_a_plan_that_no_longer_fits_the_plant_says_why():
    saved = save(current=True)
    broken = plans.get_store().get(saved["plan_id"]).model_copy(update={"draft": {"campaigns": [{"grade": "OLD", "days": 14}]}})
    s = LocalPlanStore()
    s._plans = [broken]
    plans.set_local_store(s)
    opened = client.get("/api/v1/plans/current").json()
    assert opened["result"] is None and "OLD" in opened["problem"]


def test_switching_and_deleting_plans():
    first, second = save("first", current=True), save("second")
    assert client.delete("/api/v1/plans/%d" % first["plan_id"]).status_code == 409
    assert client.post("/api/v1/plans/%d/current" % second["plan_id"]).json()["current"] is True
    assert client.delete("/api/v1/plans/%d" % first["plan_id"]).status_code == 204
    assert [p["name"] for p in client.get("/api/v1/plans").json()] == ["second"]
    assert client.get("/api/v1/plans/%d" % second["plan_id"]).json()["result"]["horizon_days"] == 14
    for method, path in (("get", "/api/v1/plans/99"), ("post", "/api/v1/plans/99/current"), ("delete", "/api/v1/plans/99")):
        assert getattr(client, method)(path).status_code == 404


def test_a_draft_that_does_not_fill_the_horizon_is_refused():
    res = client.post("/api/v1/plans", json={"name": "x", "request": REQUEST, "draft": {"campaigns": [{"grade": "BR150", "days": 3}]}})
    assert res.status_code == 422 and "horizon" in res.json()["detail"]
    assert client.get("/api/v1/plans").json() == []


def test_database_down_is_503(monkeypatch):
    import database

    monkeypatch.setattr(database, "_conn_params", {"server": "fake"})

    def down():
        raise OSError("connection refused")

    monkeypatch.setattr(database, "open_connection", down)
    assert client.get("/api/v1/plans").status_code == 503
    assert client.get("/api/v1/plans/current").status_code == 503
    assert client.post("/api/v1/plans", json={"name": "x", "request": REQUEST, "draft": DRAFT}).status_code == 503
