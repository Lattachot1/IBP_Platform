"""The client's workbooks -> planning data.

The workbooks built here copy the layout of the client's files (title rows
above the header, padded cells, merged material numbers); every code,
customer and quantity is made up.
"""

from datetime import date, datetime

import openpyxl
import pytest
from fastapi.testclient import TestClient

import database
import main
from forecasting import data as billing
from planning_data import client_files, engine_forecast, products, store
from planning_data.market_aliases import codespec_aliases
from planning_data.products import ProductUpdate

client = TestClient(main.app)

GROUPS = ["BR150", "BR150L", "BR150B", "BR360B", "VCR412", "VCR617", "BR150LGN"]
STOCK_DAY = datetime(2026, 12, 9)


def master_workbook() -> openpyxl.Workbook:
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Product Master"
    ws.append(["Product Group", "Product", "CodeSpec1", "CodeSpec2", "CodeSpec3", "CodeSpec4"])
    ws.append(["BR150", "BR150(AA) ST", "499001-ST,WS", "499001-ST", None, None])     # combined + one of its parts
    ws.append(["BR150", "BR150(AA)  HM", "499001-HM ", None, None, None])
    ws.append(["BR150", "BR150GN (AA) SH", "499009-SH", None, None, None])            # no group of its own
    ws.append(["BR150L", "BR150L (AA) MI", "499002-MI-CH", "499003-MI-CH", None, None])
    ws.append(["BR150L", "BR150L (AA) MI", "499002-MI-EU", None, None, None])
    ws.append(["BR150L", "BR150LGN (AA) SH", "499004-SH", None, None, None])          # filed under BR150L
    ws.append(["BR150B", "BR360B (AA)", "499005-SS", None, None, None])               # filed under BR150B
    ws.append(["BR130B", "BR130B (AA)", "499006-ST", None, None, None])               # the plant does not make it
    spec = wb.create_sheet("Customer Spec")
    spec.append(["Material", None, "Spec.", "REV", "REV Spec", "Ship to pt", "Ship to pt", "Remark"])
    spec.append([499001, "499001-80001", "ST,WS", None, None, 80001, "Customer A", None])
    spec.append([None, "499001-80002", "ST,WS", "x", "HM", 80002, "Customer B", None])   # the revised spec counts
    spec.append([499002, "499002-80003", "MI-EU", None, None, 80003, "Customer C", None])
    spec.append([499006, "499006-80001", "ST", None, None, 80001, "Customer A", None])
    return wb


def _stock_row(spec, batch, free=0, in_qc=0, blocked=0, on_off="On", day=STOCK_DAY, place="W001"):
    material, _, market = spec.partition("-")
    return [day, "9001", material, "MOCK", batch, market, "KG", free, place, 0, in_qc, 0, 0, blocked,
            free + in_qc + blocked, 0, spec, on_off]


ORDER_LINES = [
    ["499001 ", "MOCK ", 20.0, datetime(2026, 12, 9), "80001", "Customer A ", "1200", "7000000001 "],   # shipped
    ["499001", "MOCK", 40.0, datetime(2026, 12, 20), "80001", "Customer A", "1200", "7000000002"],
    ["499001", "MOCK", 40.0, datetime(2026, 12, 20), "80001", "Customer A", "1200", "7000000002"],      # copy
    ["499001", "MOCK", 10.0, datetime(2026, 12, 15), "80002", "Customer B", "1200", "7000000002"],
    ["499002", "MOCK", 30.0, datetime(2027, 1, 5), "80003", "Customer C", "1200", "7000000003"],
    ["499002", "MOCK", 5.0, datetime(2026, 12, 28), "80009", "Customer D", "1200", "7000000004"],       # no spec
    ["499006", "MOCK", 6.0, datetime(2026, 11, 28), "80001", "Customer A", "1200", "7000000005"],       # not made
]


def sap_workbook(stock_rows=None, order_lines=None) -> openpyxl.Workbook:
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "MKT_TSL_INV_ZMMR021_IBP"
    ws.append(["a note above the header"])
    ws.append(["date", "Plant", "Material", "Material Description", "Batch", "QC Judgement", "Base Unit of Measure",
               "Unrestricted", "Storage Location", "Stock in transfer", "In Quality Insp#", "Restricted-Use Stock",
               "Returns", "Blocked", "Total Stock", "Total Value", "Mat+Spec", "On-Off"])
    for row in stock_rows if stock_rows is not None else [
        _stock_row("499001-WS", "912031WS", free=12600),
        _stock_row("499001-ST", "912031ST", free=1400, place="W002"),
        _stock_row("499001-HM", "912042HM", in_qc=60000),
        _stock_row("499001-HM", "912042HM", in_qc=3000, place="W002"),        # the same batch in a second place
        _stock_row("499002-MI", "911011MI", free=5000, in_qc=1000),           # still in QC after a month
        _stock_row("499005-SS", "SAMPLE", in_qc=2000),                        # no date in the batch number
        _stock_row("499001-Z", "912031Z", free=7000, blocked=500),
        _stock_row("499008-S5", "912031S5", free=8000, on_off="Off"),
        _stock_row("499007-ST", "912031ST", free=9000),
        _stock_row("499001-ST", "911201ST", free=99000, day=datetime(2026, 12, 2)),   # an older report
    ]:
        ws.append(row)
    orders = wb.create_sheet("MKT_TSL_SALE_ZSDR001_IBP")
    orders.append(["a note above the header"])
    orders.append([])
    orders.append(["Material", "Sales Order Des  ", "Order Qty_TON", "LoadingDate", "Ship-to Code", "Ship-to pt ",
                   "Sales Org ", "Sales Order"])
    for line in ORDER_LINES if order_lines is None else order_lines:
        orders.append(line)
    return wb


def status_workbook() -> openpyxl.Workbook:
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Sale forecast"
    ws.append(["title"])
    ws.append(["Grade name", "Customer name", "Country", datetime(2026, 11, 1), datetime(2026, 12, 1)])
    ws.append(["BR150(AA) ST", "Customer A", "TH", 500, 100])
    ws.append(["BR150GN (AA)-SH", "Customer E", "TH", 0, 25])
    ws.append(["Grand Total", None, None, 500, 125])
    return wb


@pytest.fixture
def folder(tmp_path, monkeypatch):
    """DemandModel/ with the three workbooks; memory mode, nothing loaded yet."""
    master_workbook().save(tmp_path / client_files.MASTER_FILE)
    sap_workbook().save(tmp_path / client_files.SAP_FILE)
    status_workbook().save(tmp_path / "Product Status 2026.xlsx")
    monkeypatch.setattr(billing, "DATA_DIR", tmp_path)
    monkeypatch.setattr(client_files, "_cache", {})
    monkeypatch.setattr(client_files, "_last_error", None)
    monkeypatch.setattr(database, "_conn_params", None)
    monkeypatch.setattr(products, "_memory_store", None)
    monkeypatch.setattr(store, "_memory_store", None)
    monkeypatch.delenv("IBP_SAMPLE_DATA")
    return tmp_path


def left_out(data) -> dict:
    return {(item.area, item.reason): (item.rows, round(item.tons, 3)) for item in data.left_out}


# ----------------------------------------------------------------------------
# reading
# ----------------------------------------------------------------------------
def test_products_are_material_and_market():
    master = client_files.parse_master(master_workbook(), GROUPS)
    assert {p.material_no: p.group_code for p in master.products} == {
        "499001-ST,WS": "BR150",       # the combined spec is one product, its parts are not listed again
        "499001-HM": "BR150",
        "499009-SH": "BR150",          # BR150GN is no plant group: the sheet's own group
        "499002-MI": "BR150L",         # MI-CH and MI-EU: stock is only kept per market
        "499003-MI": "BR150L",
        "499004-SH": "BR150LGN",       # the group in the product name wins over the sheet's group
        "499005-SS": "BR360B",
    }
    assert master.product_of("499001-WS") == "499001-ST,WS"
    assert master.product_of("499002-MI-EU") == "499002-MI"
    assert master.product_of("499006-ST") is None
    assert master.customer_product == {
        "499001-80001": "499001-ST,WS", "499001-80002": "499001-HM", "499002-80003": "499002-MI"}


@pytest.mark.parametrize("batch, report, made", [
    ("912042HM", date(2026, 12, 9), date(2026, 12, 4)),
    ("912042HM", date(2027, 1, 6), date(2026, 12, 4)),
    ("809101ST", date(2026, 12, 9), date(2025, 9, 10)),
    ("001051ST", date(2027, 1, 6), date(2027, 1, 5)),
    ("912201HM", date(2026, 12, 9), None),       # after the report
    ("913011HM", date(2026, 12, 9), None),       # month 13
    ("SAMPLE", date(2026, 12, 9), None),
])
def test_production_date_from_the_batch_number(batch, report, made):
    assert client_files.batch_date(batch, report) == made


def test_stock_and_lots_of_the_latest_report(folder):
    data = client_files.load()
    assert data.snapshot_date == date(2026, 12, 9)
    assert {r.material_no: r.on_hand_tons for r in data.stock} == {"499001-ST,WS": 14.0, "499002-MI": 5.0}
    lots = {lot.lot_no: (lot.material_no, lot.tons, lot.produced_date, lot.release_date) for lot in data.lots}
    assert lots == {
        # both storage places of the batch; day 5 of QC is over, yet it was still in QC on the 9th
        "499001-912042HM": ("499001-HM", 63.0, date(2026, 12, 4), date(2026, 12, 10)),
        "499002-911011MI": ("499002-MI", 1.0, date(2026, 11, 1), date(2026, 12, 10)),
        "499005-SAMPLE": ("499005-SS", 2.0, date(2026, 12, 9), date(2026, 12, 14)),
    }
    seen = left_out(data)
    assert seen["Stock", "non-prime (market code Z)"] == (1, 7.0)
    assert seen["Stock", "blocked"] == (1, 0.5)
    assert seen["Stock", "off-grade material"] == (1, 8.0)
    assert seen["Stock", "code is not in the product master"] == (1, 9.0)
    assert [i.rows for i in data.left_out if i.area == "Lots in QC"] == [1]


def test_orders_are_open_after_the_stock_date_and_copies_are_dropped(folder):
    data = client_files.load()
    assert [(o.order_no, o.item_no, o.material_no, o.tons, o.shipped_tons, o.status, o.ship_to) for o in data.orders] == [
        ("7000000001", 10, "499001-ST,WS", 20.0, 20.0, "closed", "80001"),
        ("7000000002", 10, "499001-HM", 10.0, 0.0, "open", "80002"),
        ("7000000002", 20, "499001-ST,WS", 40.0, 0.0, "open", "80001"),
        ("7000000003", 10, "499002-MI", 30.0, 0.0, "open", "80003"),
    ]
    seen = left_out(data)
    assert seen["Sales orders", "identical copy of a line that is already counted"] == (1, 40.0)
    assert seen["Sales orders", "no customer spec for this material and ship-to, still open"] == (1, 5.0)
    assert seen["Sales orders", "no customer spec for this material and ship-to, already shipped"] == (1, 6.0)


def test_item_numbers_do_not_depend_on_the_row_order(folder):
    master = client_files.load_master()
    first = client_files.parse_orders(sap_workbook(), master, date(2026, 12, 9))
    again = client_files.parse_orders(sap_workbook(order_lines=ORDER_LINES[::-1]), master, date(2026, 12, 9))
    assert first == again


def test_sale_forecast_starts_in_the_stock_month_and_uses_the_master_groups(folder):
    data = client_files.load()
    assert [(f.group_code, f.forecast_month, f.source, f.tons) for f in data.forecasts] == [
        ("BR150", date(2026, 12, 1), "manual", 125.0)]


def test_a_missing_sheet_or_column_is_named():
    with pytest.raises(client_files.ClientFileError, match="ZMMR021"):
        client_files.parse_stock(master_workbook(), client_files.parse_master(master_workbook(), GROUPS), 5)
    wb = sap_workbook()
    wb["MKT_TSL_INV_ZMMR021_IBP"]["K2"] = "renamed"
    with pytest.raises(client_files.ClientFileError, match="In Quality Insp#"):
        client_files.parse_stock(wb, client_files.parse_master(master_workbook(), GROUPS), 5)


def test_other_imports_know_the_market_codes_of_the_master(folder):
    aliases = codespec_aliases()
    assert aliases["499001-ST"] == aliases["499001-WS"] == "499001-ST,WS"
    assert aliases["499002-MI-EU"] == "499002-MI"


# ----------------------------------------------------------------------------
# memory mode
# ----------------------------------------------------------------------------
def test_memory_mode_starts_with_the_client_files(folder):
    assert {p.material_no for p in products.get_store().list()} >= {"499001-ST,WS", "499005-SS"}
    assert not [p for p in products.get_store().list() if p.material_no.startswith("99")]       # nothing from the mock
    assert store.get_store().stock_snapshot().snapshot_date == date(2026, 12, 9)
    assert client.get("/api/health").json()["planning_data"] == {
        "source": "client_files", "snapshot_date": "2026-12-09"}


def test_sample_data_can_be_forced(folder, monkeypatch):
    monkeypatch.setenv("IBP_SAMPLE_DATA", "1")
    assert client.get("/api/health").json()["planning_data"] == {"source": "sample", "snapshot_date": "2026-11-06"}


def test_unreadable_files_leave_the_sample_data_and_say_so(folder):
    (folder / client_files.SAP_FILE).write_bytes(b"not a workbook")
    status = client.get("/api/health").json()["planning_data"]
    assert status["source"] == "sample" and status["error"]
    assert client.get("/api/v1/client-files").status_code == 422


def test_engine_forecast_joins_the_client_files_but_not_the_sample_data(folder, monkeypatch):
    published = []
    monkeypatch.setattr(engine_forecast, "publish", lambda engine: published.append(engine) or {
        "rows": 1, "first_month": "2026-12", "last_month": "2026-12"})
    engine_forecast.publish_after_training({"grades": {}})
    assert len(published) == 1
    monkeypatch.setattr(products, "_memory_store", products.MemoryProductStore(products.load_mock_products()))
    engine_forecast.publish_after_training({"grades": {}})
    assert len(published) == 1


# ----------------------------------------------------------------------------
# importing again
# ----------------------------------------------------------------------------
def _newer_files(folder):
    """A week later: one lot left QC, order 7000000002 lost a line."""
    sap_workbook(
        stock_rows=[_stock_row("499001-HM", "912042HM", free=63000, day=datetime(2026, 12, 16))],
        order_lines=[ORDER_LINES[1], ORDER_LINES[4]],
    ).save(folder / client_files.SAP_FILE)
    client_files._cache.clear()


def test_a_newer_report_releases_lots_and_cancels_dropped_items(folder):
    planning = store.get_store()
    products.get_store().update("499001-HM", ProductUpdate(min_stock_tons=80, updated_by="planner"))
    _newer_files(folder)

    counted = client.post("/api/v1/client-files/import?dry_run=true").json()
    assert counted["changes"] == {
        "products_added": 0, "lots_released": 3, "items_cancelled": 1, "open_orders_not_in_file": 0}
    assert planning.stock_snapshot().snapshot_date == date(2026, 12, 9)          # the dry run kept nothing

    assert client.post("/api/v1/client-files/import").json()["changes"] == counted["changes"]
    assert planning.stock_snapshot().snapshot_date == date(2026, 12, 16)
    assert planning.qc_lots("in_qc") == []
    # released on or before the report: already part of its stock, not counted twice
    assert all(lot.release_date <= date(2026, 12, 16) for lot in planning.qc_lots("released"))
    open_items = [(o.order_no, o.item_no, o.tons) for o in planning.sales_orders(status="open")]
    assert open_items == [("7000000002", 10, 40.0), ("7000000003", 10, 30.0)]
    assert products.get_store().get("499001-HM").min_stock_tons == 80            # the planner's figure stays


def test_import_replaces_the_sample_data(folder, monkeypatch):
    monkeypatch.setattr(products, "_memory_store", products.MemoryProductStore(products.load_mock_products()))
    assert client.post("/api/v1/client-files/import?dry_run=true").json()["dry_run"] is True
    assert products.get_store().source == "sample"
    client.post("/api/v1/client-files/import")
    assert products.get_store().source == "client_files"
    assert {p.material_no[:2] for p in products.get_store().list()} == {"49"}
    assert client.get("/api/v1/client-files").json()["open_orders"] == 3


def test_missing_files_are_named(folder):
    (folder / client_files.MASTER_FILE).unlink()
    assert client.get("/api/v1/client-files").json() == {
        "available": False, "needed": [client_files.MASTER_FILE, client_files.SAP_FILE]}
    refused = client.post("/api/v1/client-files/import")
    assert refused.status_code == 422 and client_files.MASTER_FILE in refused.json()["detail"]
