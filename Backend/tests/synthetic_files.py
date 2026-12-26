"""A made-up billing extract and butadiene price workbook in the layout of the
client's files (note row above the header, cp874, YYYY/MM/DD billing dates;
weekly prices with H/L/M types), without any company data.

The selling price is 500 (+200 per grade) + 1.0 x the butadiene price of the
month before + noise, so the pass-through model has a signal to find. Like a
real extract, the billing file ends in a month that has only just begun.
"""

from pathlib import Path

import numpy as np
import pandas as pd

GRADES = ["UBEPOL BR150", "UBEPOL BR150L"]
RARE_GRADE = "UBEPOL BR150LGN"          # sold too rarely for a price model
RARE_PRICE = 3000.0
N_MONTHS = 60


def complete_months(n: int = N_MONTHS) -> pd.PeriodIndex:
    last = pd.Timestamp.today().to_period("M") - 1
    return pd.period_range(last - (n - 1), last, freq="M")


def butadiene(months: pd.PeriodIndex, seed: int = 1) -> pd.Series:
    level = 1000 + np.cumsum(np.random.default_rng(seed).normal(0, 60, len(months)))
    return pd.Series(np.clip(level, 400, None), index=months)


def write_butadiene(path: Path, prices: pd.Series) -> None:
    rows = []
    for period, value in prices.items():
        for day in (5, 12, 19, 26):
            row = {"date": pd.Timestamp(period.year, period.month, day), "symbol_code": "PA0033242"}
            rows.append({**row, "price_type": "M", "value": float(value)})
            rows.append({**row, "price_type": "H", "value": float(value) * 1.05})      # must be ignored
    with pd.ExcelWriter(path, engine="openpyxl") as writer:
        pd.DataFrame({"field": ["date"], "meaning": ["date of the price"]}).to_excel(
            writer, sheet_name="price_history_dic", index=False)
        pd.DataFrame(rows).to_excel(writer, sheet_name="price_history", index=False)


def invoice(day: pd.Timestamp, grade: str, tons: float, price: float, currency: str = "USD", **changes) -> dict:
    """One export invoice line: freight and insurance add 3% to the FOB price."""
    rate = {"USD": 1.0, "THB": 33.0, "EUR": 0.9}[currency]
    fob, net = price * tons, price * tons * 1.03
    return {
        "Billing Date": day.strftime("%Y/%m/%d"), "Billing Type": "ZP03", "Grade": grade, "QTY(ton)": round(tons, 3),
        "Curr.": currency, "Rate": 33.0, "FOB Amount adj": round(fob * rate, 2), "Net Amount adj": round(net * rate, 2),
        "NetAmtUSD": round(net, 2), "Ship-to Code": 7001, "DstC": "VN", "Incoterms 1": "CIF",
        "Incoterms 2": "HAIPHONG, VIETNAM", "ETD Date": (day + pd.Timedelta(days=2)).strftime("%Y/%m/%d"),
        "ETA Date": (day + pd.Timedelta(days=12)).strftime("%Y/%m/%d"), "FreightUSD": round(tons * 40, 2),
        "Sales Order Number": "O-1", **changes,
    }


def write_billing(path: Path, months: pd.PeriodIndex, prices: pd.Series, seed: int = 2) -> None:
    rng = np.random.default_rng(seed)
    rows = []
    for number, grade in enumerate(GRADES):
        for i, period in enumerate(months):
            price = 500 + 200 * number + float(prices.iloc[max(i - 1, 0)]) + rng.normal(0, 20)
            tons = 1000 + 100 * number + rng.normal(0, 80)
            for j, currency in enumerate(("USD", "THB", "EUR")):
                rows.append(invoice(pd.Timestamp(period.year, period.month, 10 + j), grade, tons / 3, price, currency))
    last = months[-1].start_time
    rows.append(invoice(last, RARE_GRADE, 60, RARE_PRICE))
    # a void document and a line without an exchange rate yet: ignored everywhere
    rows.append(invoice(last, GRADES[0], 999, 1.0, **{"Billing Type": "ZV01"}))
    rows.append(invoice(last, GRADES[0], 50, 1e7, NetAmtUSD=0.0))
    # the month the extract was taken in: dropped by the loader
    rows.append(invoice((months[-1] + 1).start_time, GRADES[0], 1, 1.0))
    with open(path, "w", encoding="cp874", newline="") as handle:
        handle.write("made-up billing extract; the header is on the next row\n")
    pd.DataFrame(rows).to_csv(path, mode="a", index=False, encoding="cp874")
