"""
Which open orders stock and lots in QC already serve (optimization.coverage).
Hand-made records: every quantity below is made up.
"""

from datetime import date, datetime, timezone

import pytest
from fastapi.testclient import TestClient

import database
import main
from optimization import coverage, planning
from planning_data import products, store
from planning_data.records import QcLot, SalesOrder, StockRow, StockSnapshot

client = TestClient(main.app)
STOCK_DAY = date(2026, 11, 8)
START = date(2026, 11, 9)
NOW = datetime(2026, 11, 5, tzinfo=timezone.utc)


def product(material, group="BR150"):
    return products.Product(material_no=material, description="Product " + material, group_code=group,
                            min_stock_tons=0, is_active=True, updated_at=NOW, updated_by="test")


def order(no, material, tons, due):
    return SalesOrder(order_no=no, item_no=10, material_no=material, tons=tons, shipped_tons=0,
                      due_date=due, status="open")


def lot(no, material, tons, release):
    return QcLot(lot_no=no, material_no=material, tons=tons, produced_date=date(2026, 11, 6),
                 release_date=release, status="in_qc")


def cover(products_, stock=(), lots=(), orders=()):
    snapshot = StockSnapshot(snapshot_date=STOCK_DAY,
                             rows=[StockRow(material_no=m, on_hand_tons=t) for m, t in dict(stock).items()])
    return coverage.order_coverage(planning.build_inputs(
        ["BR150", "BR150L"], products_, snapshot, list(lots), list(orders), [], START, 366, 5))


def test_stock_and_lots_serve_the_earliest_orders_first():
    result = cover([product("A")], stock={"A": 100}, lots=[lot("1", "A", 50, date(2026, 11, 11))], orders=[
        order("3", "A", 70, date(2026, 12, 1)),
        order("1", "A", 90, date(2026, 11, 10)),
        order("2", "A", 40, date(2026, 11, 20)),
    ])
    row = result["products"][0]
    assert (row["orders"], row["open_tons"], row["covered_tons"], row["to_produce_tons"]) == (3, 200.0, 150.0, 50.0)
    # orders 1 and 2 are covered; order 3 has only 20 t left and needs new output by 26 November
    assert (row["orders_to_produce"], row["first_due"], row["produce_by"]) == (1, "2026-12-01", "2026-11-26")
    assert row["late_orders"] == 0


@pytest.mark.parametrize("stock, release, due, late", [
    (0, None, date(2026, 11, 13), 1),                    # made on day one it leaves QC on the 14th
    (0, None, date(2026, 11, 14), 0),
    (0, date(2026, 11, 12), date(2026, 11, 11), 1),      # the lot is released a day too late
    (0, date(2026, 11, 12), date(2026, 11, 12), 0),
    (50, None, date(2026, 11, 3), 1),                    # overdue: it ships late although the stock is there
])
def test_an_order_is_late_when_new_output_cannot_help(stock, release, due, late):
    lots = [lot("1", "A", 50, release)] if release else []
    row = cover([product("A")], stock={"A": stock}, lots=lots, orders=[order("1", "A", 50, due)])["products"][0]
    assert (row["late_orders"], row["late_tons"]) == (late, 50.0 * late)


def test_groups_and_totals_add_up_and_urgent_products_come_first():
    result = cover(
        [product("A"), product("B"), product("C", "BR150L"), product("D", "BR150L")],
        stock={"A": 30, "D": 500},
        orders=[order("1", "A", 100, date(2026, 12, 20)), order("2", "B", 25, date(2026, 11, 30)),
                order("3", "D", 60, date(2026, 11, 15))])
    assert [p["material_no"] for p in result["products"]] == ["B", "A", "D"]      # C has no order, D is covered
    groups = {g["group"]: g for g in result["groups"]}
    assert (groups["BR150"]["to_produce_tons"], groups["BR150"]["first_due"]) == (95.0, "2026-11-30")
    assert (groups["BR150L"]["stock_tons"], groups["BR150L"]["to_produce_tons"]) == (500.0, 0)
    assert groups["BR150L"]["first_due"] is None
    totals = result["totals"]
    assert (totals["open_tons"], totals["covered_tons"], totals["to_produce_tons"]) == (185.0, 90.0, 95.0)
    assert (totals["orders"], totals["orders_to_produce"]) == (3, 2)


def test_endpoint_starts_the_day_after_the_latest_stock(monkeypatch):
    monkeypatch.setattr(database, "_conn_params", None)
    monkeypatch.setattr(products, "_memory_store", None)
    monkeypatch.setattr(store, "_memory_store", None)
    stock = client.get("/api/v1/stock").json()
    body = client.get("/api/v1/order-coverage").json()
    assert body["snapshot_date"] == stock["snapshot_date"]
    assert date.fromisoformat(body["start_date"]) == date.fromisoformat(stock["snapshot_date"]).replace(
        day=int(stock["snapshot_date"][-2:]) + 1)
    open_tons = sum(o["open_tons"] for o in client.get("/api/v1/sales-orders?status=open").json())
    assert body["totals"]["open_tons"] == pytest.approx(open_tons)
    assert body["totals"]["to_produce_tons"] == pytest.approx(sum(p["to_produce_tons"] for p in body["products"]))


def test_endpoint_needs_the_database_when_one_is_configured(monkeypatch):
    from planning_data.sql import StoreUnavailable

    def down():
        raise StoreUnavailable("down")

    monkeypatch.setattr(store, "get_store", down)
    assert client.get("/api/v1/order-coverage").status_code == 503
