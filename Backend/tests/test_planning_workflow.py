from datetime import date
from io import BytesIO

from fastapi.testclient import TestClient
from openpyxl import Workbook

import database
import main
from optimization import planning
from planning_data import products, store, workflow


def test_full_order_snapshot_pools_stock_for_one_product(monkeypatch):
    monkeypatch.setattr(database, "_conn_params", None)
    monkeypatch.setattr(workflow, "_memory", {})
    master = products.MemoryProductStore()
    for key in ["400003-ST,WS", "400004-L"]:
        master.create(products.ProductCreate(material_no=key, description=key, group_code="BR150"))
    monkeypatch.setattr(products, "_memory_store", master)
    monkeypatch.setattr(store, "_memory_store", store.MemoryPlanningStore())
    api = TestClient(main.app)
    root = "/api/v1/"
    feed = root + "imports/sales-orders/snapshot"
    rule = root + "planning-workflow/ship-to"
    demand = root + "planning-workflow/monthly-demand"
    catalog = root + "planning-workflow"
    grid = root + "product-demand-grid?start_month=2026-11&months=1"
    day = date(2026, 11, 1)
    month = day.isoformat()
    line = {"Sales Order": 2000067382, "Ship-to Code": 10685, "Material": 400003,
            "Order Qty_TON": 80, "LoadingDate": "2026-11-15"}
    snapshot = {"source_updated_at": "2026-11-01T00:00:00Z", "orders": [line, line]}
    assert api.put(feed, json=snapshot).status_code == 200
    assert len(api.get(catalog).json()["pending"]) == 2
    assert api.get(grid).status_code == 422
    assert api.post(root + "optimize", json={"use_planning_data": True}).status_code == 422
    assert api.put(rule, json={"material": "400003", "ship_to": "10685", "code": "400003-ST",
                               "customer": "Planning customer"}).status_code == 200
    workspace = api.get(catalog).json()
    assert workspace["pending"] == []
    assert [(o["source_material_no"], o["material_no"], o["product_key"], o["customer"])
            for o in workspace["orders"]] == [
        ("400003", "400003-ST", "400003-ST,WS", "Planning customer"),
        ("400003", "400003-ST", "400003-ST,WS", "Planning customer"),
    ]
    rows = api.get(grid).json()
    assert rows[0]["months"][0]["ordered_tons"] == 160
    assert api.put(catalog + "/products/400003-ST,WS/codes", json={"codes": ["400004-L"]}).status_code == 422
    assert api.put(catalog + "/products/400003-ST,WS/codes",
                   json={"codes": ["400003-ST,WS", "400003-ST"]}).status_code == 200
    family = api.get(catalog).json()["products"][0]
    assert family["code_specs"] == ["400003-ST,WS", "400003-ST"]
    assert family["codes"] == ["400003-ST", "400003-WS"]
    assert api.put(demand, json={"months": {month: {"400003-ST,WS": 159}}, "versions": {month: 0}}).status_code == 422
    saved = {"months": {month: {"400003-ST,WS": 240}}, "versions": {month: 0}}
    assert api.put(demand, json=saved).status_code == 200
    assert api.put(demand, json=saved).status_code == 422
    assert api.get(grid).json()[0]["months"][0]["saved_tons"] == 240
    stock = {"source_updated_at": snapshot["source_updated_at"], "snapshot_date": month,
             "rows": [{"material_no": "400003-ST", "on_hand_tons": 5},
                      {"material_no": "400003-ws", "on_hand_tons": 10}]}
    assert api.put(root + "imports/stock/snapshot", json=stock).status_code == 200
    inputs = planning.load_inputs(["BR150"], day, 30, 3, {day: {"400003-ST,WS": 240}})
    planned = {p.material_no: p for p in inputs.products}
    assert sorted(planned) == ["400003-ST,WS", "400004-L"]
    assert planned["400003-ST,WS"].start_stock == 15
    assert planned["400003-ST,WS"].demand == {14: 160}
    assert planned["400003-ST,WS"].expected == {29: 80}
    assert sum(o.open_tons for o in inputs.orders) == 160
    adjust_url = root + "stock-adjustments/400003-WS"
    assert api.put(adjust_url, json={"tons": 12}).status_code == 200
    assert api.get(catalog).json()["products"][0]["stock_tons"] == 17
    product_adjust_url = root + "stock-adjustments/400003-ST%2CWS?by_product=true"
    assert api.put(product_adjust_url, json={"tons": 22}).json()["material_no"] == "400003-ST,WS"
    assert api.get(catalog).json()["products"][0]["stock_tons"] == 22
    assert api.put(product_adjust_url, json={"tons": None}).status_code == 200
    assert api.get(catalog).json()["products"][0]["stock_tons"] == 15
    assert api.put(feed, json=snapshot).status_code == 200
    later = {"source_updated_at": "2026-11-02T00:00:00Z",
             "orders": [{**line, "Material": " 400003-ws ", "LoadingDate": "2026-12-03"}]}
    assert api.put(feed, json=later).status_code == 200
    assert api.get(grid).json()[0]["months"][0]["ordered_tons"] == 0
    assert api.put(feed, json=snapshot).status_code == 422
    assert api.get(root + "sales-orders").json()[0]["due_date"] == "2026-12-03"
    matched = api.get(catalog).json()["orders"][0]
    assert matched["material_no"] == "400003-WS"
    assert matched["product_key"] == "400003-ST,WS"
    assert api.put(feed, json={**later, "source_updated_at": "2026-11-03T00:00:00Z", "orders": []}).status_code == 200
    assert api.get(root + "sales-orders").json() == []


def test_customer_spec_import_uses_only_confirmed_columns(monkeypatch):
    monkeypatch.setattr(database, "_conn_params", None)
    monkeypatch.setattr(workflow, "_memory", {})
    master = products.MemoryProductStore()
    master.create(products.ProductCreate(material_no="400003-ST,WS", description="BR150(MN) ST", group_code="BR150"))
    monkeypatch.setattr(products, "_memory_store", master)
    monkeypatch.setattr(store, "_memory_store", store.MemoryPlanningStore())
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "Customer Spec"
    sheet.append(["Material", None, "Spec.", "REV", "REV Spec", "Ship to pt", "Ship to pt", "Remark"])
    sheet.append([None, "400003-00123", "ST", date(2026, 1, 1), "WS", "00123", "Customer A", "ignored"])
    sheet.append([400003, None, "ST,WS", None, None, 456, "Customer B", None])
    content = BytesIO()
    workbook.save(content)
    api = TestClient(main.app)
    url = "/api/v1/planning-workflow"
    result = api.post(url + "/ship-to/from-workbook", content=content.getvalue())
    assert result.json() == {"inserted": 2, "ambiguous_pairs": 0}
    assert api.get(url).json()["mappings"] == [{
        "material": "400003", "ship_to": "00123", "customer": "Customer A", "code": "400003-ST",
    }, {"material": "400003", "ship_to": "456", "customer": "Customer B", "code": "400003-ST,WS"}]


def test_create_one_product_with_multiple_code_specs(monkeypatch):
    monkeypatch.setattr(database, "_conn_params", None)
    monkeypatch.setattr(workflow, "_memory", {})
    monkeypatch.setattr(products, "_memory_store", products.MemoryProductStore())
    monkeypatch.setattr(store, "_memory_store", store.MemoryPlanningStore())
    api = TestClient(main.app)
    new = {"material_no": "123456-ST,WS", "description": "One product", "group_code": "BR150",
           "codes": ["123456-ST,WS", "123456-ST", "123456-HM"]}
    assert api.post("/api/v1/products", json=new).status_code == 201
    catalog = api.get("/api/v1/planning-workflow").json()["products"]
    assert len(catalog) == 1
    assert catalog[0]["code_specs"] == new["codes"]
    assert catalog[0]["codes"] == ["123456-ST", "123456-WS", "123456-HM"]
    collision = {**new, "material_no": "123456-CT", "codes": ["123456-CT", "123456-WS"]}
    assert api.post("/api/v1/products", json=collision).status_code == 422
    assert len(api.get("/api/v1/products").json()) == 1
