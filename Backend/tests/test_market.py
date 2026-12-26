"""The background job behind the price and shipping pages, and its API."""

import pytest
from fastapi.testclient import TestClient

import main
from forecasting import data as billing_data
from forecasting import market
from planning_data import shipping
from synthetic_files import GRADES, N_MONTHS

client = TestClient(main.app)


@pytest.fixture(autouse=True)
def nothing_left_behind():
    before = dict(market._state)
    yield
    market._state.update(before)


@pytest.fixture
def ready(price_engines, synthetic_files):
    lanes = shipping.lanes_from_billing(billing_data.load_billing_frame(synthetic_files["billing"]))
    market.set_parts({**price_engines, "shipping": lanes})


@pytest.fixture
def folder(monkeypatch, tmp_path, synthetic_files):
    """The job reads the made-up files and keeps its cache in a folder of its own."""
    monkeypatch.setenv("FORECAST_CACHE_PATH", str(tmp_path / "engine.joblib"))
    monkeypatch.setenv("DEMAND_DATA_PATH", str(synthetic_files["billing"]))
    monkeypatch.setenv("BD_PRICE_PATH", str(synthetic_files["butadiene"]))
    return tmp_path


def quick_builders(calls, fail=()):
    """Stand-ins for the engines: what counts here is when they run."""
    def make(part):
        def run():
            calls.append(part)
            if part in fail:
                raise ValueError("no %s today" % part)
            return {"part": part}
        return run
    return lambda orders: {part: make(part) for part in market.PARTS}


# ----------------------------------------------------------------------------
# the job
# ----------------------------------------------------------------------------
def test_without_files_every_part_says_what_is_missing(monkeypatch):
    monkeypatch.delenv("BD_PRICE_PATH", raising=False)
    market.refresh(background=False)
    status = market.status()
    assert status["status"] == "unavailable" and set(status["missing"]) == set(market.PARTS)
    answer = client.get("/api/v1/raw-material-price/history")
    assert answer.status_code == 503 and "price_history" in answer.json()["detail"]
    assert "billing extract" in client.get("/api/v1/shipping/lanes").json()["detail"]
    assert client.get("/api/health").json()["market"]["status"] == "unavailable"


def test_the_parts_are_kept_until_a_file_changes(monkeypatch, folder, tmp_path, synthetic_files):
    calls = []
    monkeypatch.setattr(market, "_builders", quick_builders(calls))
    market.refresh(background=False)
    built_at = market.status()["built_at"]
    market.set_parts({})
    market.refresh(background=False)
    assert calls == list(market.PARTS)                              # the second time came from the cache
    assert market.get("price") == {"part": "price"} and market.status() == {"status": "ready", "built_at": built_at}

    market.refresh(background=False, force=True)
    assert len(calls) == 2 * len(market.PARTS)
    changed = tmp_path / "billing.csv"
    changed.write_bytes(synthetic_files["billing"].read_bytes() + b"\n")
    monkeypatch.setenv("DEMAND_DATA_PATH", str(changed))
    market.refresh(background=False)
    assert len(calls) == 3 * len(market.PARTS)


def test_a_part_that_failed_is_tried_again_at_the_next_start(monkeypatch, folder):
    calls = []
    monkeypatch.setattr(market, "_builders", quick_builders(calls, fail=("price",)))
    market.refresh(background=False)
    assert market.status()["status"] == "partly ready"
    assert market.status()["missing"] == {"price": "no price today"}
    assert market.get("rawmat") == {"part": "rawmat"}
    monkeypatch.setattr(market, "_builders", quick_builders(calls))
    market.refresh(background=False)
    assert market.status()["status"] == "ready"


def test_while_the_files_are_read_the_api_says_so():
    market.set_parts({})
    market._state["building"] = True
    answer = client.get("/api/v1/economics")
    assert answer.status_code == 503 and "try again" in answer.json()["detail"]
    assert client.get("/api/health").json()["market"] == {"status": "building"}


# ----------------------------------------------------------------------------
# the API
# ----------------------------------------------------------------------------
def test_butadiene_endpoints(ready):
    base = "/api/v1/raw-material-price"
    body = client.get(base + "/forecast", params={"horizon_months": 3}).json()
    assert body["symbol"] == "PA0033242" and [row["horizon"] for row in body["forecasts"]] == [1, 2, 3]
    assert client.get(base + "/forecast", params={"symbol": "OTHER"}).status_code == 404
    assert client.get(base + "/forecast", params={"horizon_months": 7}).status_code == 422
    assert len(client.get(base + "/history").json()["months"]) == N_MONTHS
    models = client.get(base + "/models").json()["models"]
    assert sum(1 for model in models if model["champion"]) == 1


def test_selling_price_follows_the_butadiene_case(ready):
    def fetch(case):
        params = {"product_id": GRADES[0], "horizon_months": 4, "bd_scenario": case}
        return client.get("/api/v1/price/forecast", params=params).json()

    low, base, high = fetch("low"), fetch("base"), fetch("high")
    assert low["forecast"][0] == pytest.approx(high["forecast"][0])         # month 1 follows known prices
    assert low["forecast"][3] < base["forecast"][3] < high["forecast"][3]
    assert fetch("flat")["bd_path"] == [pytest.approx(base["bd_last"], abs=0.01)] * 4
    assert client.get("/api/v1/price/forecast", params={"bd_scenario": "weird"}).status_code == 400
    assert client.get("/api/v1/price/forecast", params={"product_id": "nope"}).status_code == 404
    assert client.get("/api/v1/price/history", params={"product_id": GRADES[1]}).json()["product_id"] == GRADES[1]
    assert {row["product_id"] for row in client.get("/api/v1/price/models").json()["models"]} == set(GRADES)


def test_economics_values_every_group_and_month(ready):
    body = client.get("/api/v1/economics").json()
    assert set(body["cases"]) == {"low", "base", "high"} and len(body["months"]) == 6
    for case in body["cases"].values():
        assert list(case["butadiene"]) == body["months"]
        assert {"BR150", "BR150L", "BR150LGN"} == set(case["price"])
        assert all(list(months) == body["months"] for months in case["price"].values())
    assert set(body["held_prices"]) == {"BR150LGN"}                         # no model: the last price is held
    assert len(set(body["cases"]["high"]["price"]["BR150LGN"].values())) == 1

    changed = client.get("/api/v1/economics", params={"bd_change_pct": 25}).json()
    assert set(changed["cases"]) == {"low", "base", "high", "changed"}
    month = changed["months"][-1]
    base, moved = changed["cases"]["base"], changed["cases"]["changed"]
    assert moved["butadiene"][month] == pytest.approx(base["butadiene"][month] * 1.25, abs=0.01)
    assert moved["price"]["BR150"][month] > base["price"]["BR150"][month]


def test_a_price_series_that_ends_earlier_still_uses_the_right_months(ready):
    """Billing can be a month older than the butadiene history: its path starts with what was really paid."""
    from api import prices

    engine = market.get("rawmat")
    known = prices._butadiene_by_month(engine, "base")
    before_last, last = engine["history"][-2]["period"], engine["history"][-1]
    assert prices._path_after(before_last, known)[:2] == [last["value"], engine["forecasts"][0]["p50"]]


def test_shipping_lanes(ready):
    body = client.get("/api/v1/shipping/lanes").json()
    assert body["home"] == "TH" and body["port"] is None                    # the sample orders are not in the made-up file
    assert [lane["ship_to"] for lane in body["lanes"]] == ["7001"]
    assert body["lanes"][0]["transit_days"] == 10
