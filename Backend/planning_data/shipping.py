"""How long an order travels: the shipping lanes behind the ship-to codes.

An order's due date is its loading date at the factory. The billing extract
says what happens after it, invoice by invoice: the country and place it went
to, the sailing (ETD) and arrival (ETA) dates and the freight. Per ship-to
code that gives the usual transit time and a slow one (9 of 10 shipments
arrive faster). Domestic invoices carry no sailing dates: they leave by truck
on the loading day.

Only codes and places are kept, never a customer name.
"""

from typing import Iterable, Optional

import pandas as pd

RECENT_MONTHS = 24
MAX_TRANSIT_DAYS = 120          # a longer one is a typing error in the dates
MAX_PORT_DAYS = 45
SLOW = 0.9
HOME = "TH"
HANDED_OVER_AT_HOME = {"EXW", "FCA", "FAS", "FOB"}      # terms whose place is where the goods leave, not where they go


def _code(values: pd.Series) -> pd.Series:
    """SAP codes come as text or as numbers read as floats."""
    return values.astype(str).str.strip().str.replace(r"\.0$", "", regex=True)


def _most_used(values: pd.Series) -> Optional[str]:
    counts = values.dropna().astype(str).str.strip().replace("", pd.NA).dropna().value_counts()
    return str(counts.index[0]) if len(counts) else None


def _place(incoterm: Optional[str], values: pd.Series) -> Optional[str]:
    """'SHANGHAI, CHINA' -> 'Shanghai': the country is a field of its own."""
    place = _most_used(values)
    if place is None or incoterm in HANDED_OVER_AT_HOME:
        return None
    return place.split(",")[0].strip().title() or None


def _days(values: pd.Series, quantile: float) -> Optional[int]:
    return int(round(values.quantile(quantile))) if len(values) else None


def _port_days(rows: pd.DataFrame, orders: Iterable) -> Optional[dict]:
    """Days between loading at the factory and sailing, from invoices whose order has one loading date."""
    loading = {}
    for order in orders:
        loading.setdefault(order.order_no, set()).add(order.due_date)
    single = {number: next(iter(days)) for number, days in loading.items() if len(days) == 1}
    loaded = pd.to_datetime(_code(rows["Sales Order Number"]).map(single))
    days = (rows["_etd"] - loaded).dt.days.dropna()
    days = days[(days >= 0) & (days <= MAX_PORT_DAYS)]
    return {"days": _days(days, 0.5), "slow_days": _days(days, SLOW), "shipments": len(days)} if len(days) else None


def lanes_from_billing(billing: pd.DataFrame, orders: Iterable = ()) -> dict:
    """The shipping lanes of the last two years, most tons first (plain types only)."""
    rows = billing[(billing["_qty"] > 0) & (billing["_month"] > billing["_month"].max() - RECENT_MONTHS)].copy()
    rows["_ship_to"] = _code(rows["Ship-to Code"])
    rows["_etd"] = pd.to_datetime(rows["ETD Date"], errors="coerce")
    rows["_eta"] = pd.to_datetime(rows["ETA Date"], errors="coerce")
    rows["_transit"] = (rows["_eta"] - rows["_etd"]).dt.days
    rows["_freight"] = pd.to_numeric(rows["FreightUSD"], errors="coerce")

    lanes = []
    for ship_to, group in rows.groupby("_ship_to"):
        transit = group["_transit"].dropna()
        transit = transit[(transit >= 0) & (transit <= MAX_TRANSIT_DAYS)]
        shipped = group[group["_etd"].notna() & group["_freight"].notna()]
        tons = float(group["_qty"].sum())
        incoterm = _most_used(group["Incoterms 1"])
        lanes.append({
            "ship_to": ship_to,
            "country": _most_used(group["DstC"]),
            "place": _place(incoterm, group["Incoterms 2"]),
            "incoterm": incoterm,
            "shipments": int(len(group)),
            "tons": round(tons, 1),
            "last_month": str(group["_month"].max()),
            "transit_days": _days(transit, 0.5),
            "transit_slow_days": _days(transit, SLOW),
            "freight_usd_t": round(float(shipped["_freight"].sum() / shipped["_qty"].sum()), 1) if len(shipped) else None,
        })
    lanes.sort(key=lambda lane: -lane["tons"])
    return {"home": HOME, "through": str(billing["_month"].max()), "months": RECENT_MONTHS,
            "port": _port_days(rows, orders), "lanes": lanes}

