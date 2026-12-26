"""Shipping lanes from billing lines."""

from datetime import date

import pandas as pd
import pytest

from forecasting import data as billing_data
from planning_data import shipping
from planning_data.records import SalesOrder
from synthetic_files import invoice

GRADE = "UBEPOL BR150"
DAY = pd.Timestamp("2026-06-01")


def frame(tmp_path, lines):
    """Lines as the billing loader returns them (it drops the last month)."""
    path = tmp_path / "billing.csv"
    path.write_text("note\n", encoding="cp874")
    later = invoice(DAY + pd.DateOffset(months=1), GRADE, 1, 1.0)
    pd.DataFrame(lines + [later]).to_csv(path, mode="a", index=False, encoding="cp874")
    return billing_data.load_billing_frame(path)


def arrives(days, **changes):
    return invoice(DAY, GRADE, 20, 1500, **{"ETD Date": DAY.strftime("%Y/%m/%d"),
                                            "ETA Date": (DAY + pd.Timedelta(days=days)).strftime("%Y/%m/%d"), **changes})


def order(number, due, item=10):
    return SalesOrder(order_no=number, item_no=item, material_no="400003-HM", tons=20, shipped_tons=20, due_date=due, status="closed")


def test_the_usual_and_the_slow_transit_come_from_the_shipments(tmp_path):
    days = [10, 10, 11, 12, 30]
    lanes = shipping.lanes_from_billing(frame(tmp_path, [arrives(d) for d in days]))["lanes"]
    assert len(lanes) == 1
    lane = lanes[0]
    assert (lane["ship_to"], lane["country"], lane["place"], lane["incoterm"]) == ("7001", "VN", "Haiphong", "CIF")
    assert (lane["shipments"], lane["tons"]) == (5, 100.0)
    assert lane["transit_days"] == 11
    assert lane["transit_slow_days"] == round(pd.Series(days).quantile(0.9))
    assert lane["freight_usd_t"] == pytest.approx(40)


def test_the_loading_port_is_not_taken_for_the_destination(tmp_path):
    lines = [arrives(12, **{"Incoterms 1": "FOB", "Incoterms 2": "LAEM CHABANG, THAILAND"})]
    lane = shipping.lanes_from_billing(frame(tmp_path, lines))["lanes"][0]
    assert (lane["incoterm"], lane["country"], lane["place"]) == ("FOB", "VN", None)


def test_impossible_dates_and_domestic_trucks_have_no_transit(tmp_path):
    lines = [arrives(12), arrives(-3), arrives(400),
             arrives(0, **{"Ship-to Code": 8002, "DstC": "TH", "Incoterms 2": None, "ETD Date": None, "ETA Date": None})]
    result = shipping.lanes_from_billing(frame(tmp_path, lines))
    by_code = {lane["ship_to"]: lane for lane in result["lanes"]}
    assert by_code["7001"]["transit_days"] == by_code["7001"]["transit_slow_days"] == 12
    home = by_code["8002"]
    assert home["country"] == result["home"] == "TH"
    assert (home["place"], home["transit_days"], home["freight_usd_t"]) == (None, None, None)


def test_port_days_count_from_the_loading_date_of_the_order(tmp_path):
    lines = [arrives(12, **{"Sales Order Number": number}) for number in ("O-1", "O-2", "O-3", "O-4")]
    orders = [order("O-1", date(2026, 5, 26)), order("O-2", date(2026, 5, 28)),
              order("O-3", date(2026, 6, 5)),                       # sailed before it was loaded: a changed date
              order("O-4", date(2026, 5, 1)), order("O-4", date(2026, 5, 20), item=20)]      # two loadings
    port = shipping.lanes_from_billing(frame(tmp_path, lines), orders)["port"]
    assert port["shipments"] == 2
    assert 4 <= port["days"] <= 6
    assert shipping.lanes_from_billing(frame(tmp_path, lines))["port"] is None


def test_only_the_last_two_years_count(tmp_path):
    old = arrives(50)
    old["Billing Date"] = (DAY - pd.DateOffset(months=30)).strftime("%Y/%m/%d")
    lane = shipping.lanes_from_billing(frame(tmp_path, [old, arrives(9)]))["lanes"][0]
    assert (lane["shipments"], lane["transit_days"], lane["last_month"]) == (1, 9, "2026-06")
