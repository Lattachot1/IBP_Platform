"""
Ingest the real billing extract (DemandModel/, .csv or .xlsx) into monthly
demand series, one per product grade.

Data rules (decided from the quality report on 2026-09-16):
- Time basis: Billing Date - the only date present for BOTH domestic
  (ZP01/ZP02, mostly DstC=TH, no ETD) and export (ZP03) invoices.
- Demand measure: QTY(ton), never revenue (revenue mixes price + FX).
- Billing types: keep ZP01/ZP02/ZP03/ZP06 (invoices) and ZR01 (returns,
  so the series is NET demand); drop ZV01/ZV02 (void docs, zero tonnage).
- The month the extract was taken in - its last one - is dropped from
  training: it looks like a demand collapse only because the month has not
  finished posting. The calendar cannot tell: an extract of September is
  still missing most of September when it is read in December.
- History: Billing Date spans 2019-04..2026-09; the four pilot grades
  have complete 89-month series (2019-04..2026-08 once the in-progress
  month is dropped).
"""

import os
from pathlib import Path

import pandas as pd

REPO_ROOT = Path(__file__).resolve().parents[2]
# Locally the data sits at the repo root; Docker mounts it elsewhere
DATA_DIR = Path(os.getenv("DEMAND_DATA_DIR", "").strip() or REPO_ROOT / "DemandModel")

DATE_COL = "Billing Date"
QTY_COL = "QTY(ton)"
TYPE_COL = "Billing Type"
LEVEL_COL = "Grade"
MATERIAL_COL = "Material Number"
DESCRIPTION_COL = "Mat Description"
EXCLUDED_TYPES = {"ZV01", "ZV02"}

# Grades with complete history (89 months after dropping the in-progress
# month) - the pilot products
PILOT_GRADES = [
    "UBEPOL BR150",
    "UBEPOL BR150L",
    "UBEPOL VCR617",
    "UBEPOL VCR412",
    "UBEPOL BR150B",    # sparse: 22 active months / 55 - intermittent methods
    "UBEPOL BR360B",    # sparse: 21 active months / 61 - intermittent methods
    "UBEPOL BR150LGN",  # sparse: occasional campaigns, few materials
]
# Grades produced as occasional campaigns -> intermittent-demand models
SPARSE_GRADES = {"UBEPOL BR150B", "UBEPOL BR360B", "UBEPOL BR150LGN"}


def find_source_file(path=None) -> Path:
    """Locate the billing extract.

    Priority: explicit path > DEMAND_DATA_PATH env > the first CSV in
    DemandModel/ whose header carries the billing columns > the first such
    '*billing*.xlsx'. The header sniff matters because DemandModel/ also
    holds companion CSVs that are not the extract (fred_*.csv downloads,
    product_codespec_effective.csv), and on Windows the case-insensitive
    sort puts some of them before 'Sale Billing...'.
    """
    if path:
        return Path(path)
    env = os.getenv("DEMAND_DATA_PATH", "").strip()
    if env:
        return Path(env)
    for candidate in sorted(DATA_DIR.glob("*.csv")):
        try:
            with candidate.open("r", encoding="latin-1", errors="replace", newline="") as fh:
                head = "".join(next(fh, "") for _ in range(3))
        except OSError:
            continue
        # "Billing Date" is ASCII, so the sniff works for the cp874 extract
        # and any utf-8 companion file alike
        if DATE_COL in head:
            return candidate
    for candidate in sorted(DATA_DIR.glob("*.xlsx")):
        if "billing" in candidate.name.lower() and _has_billing_header(candidate):
            return candidate
    raise FileNotFoundError(
        f"No billing extract (.csv or .xlsx) found in {DATA_DIR}. Put it there or "
        "set DEMAND_DATA_PATH."
    )


def _has_billing_header(workbook_path: Path) -> bool:
    """The header sits below a note row, like in the CSV extract."""
    import openpyxl

    try:
        workbook = openpyxl.load_workbook(workbook_path, read_only=True, data_only=True)
    except Exception:              # not a readable workbook (Excel lock files, a broken copy)
        return False
    try:
        rows = workbook.worksheets[0].iter_rows(max_row=3, values_only=True)
        return any(str(cell).strip() == DATE_COL for row in rows for cell in row)
    finally:
        workbook.close()


def _read_extract(source: Path) -> pd.DataFrame:
    # row 0 is a human note row, the header is row 1. Material numbers are
    # codes, not numbers: read as text so a leading zero would survive
    if source.suffix.lower() == ".xlsx":
        return pd.read_excel(source, header=1, dtype={MATERIAL_COL: str})
    # cp874 = Thai Excel ANSI
    return pd.read_csv(source, header=1, encoding="cp874", low_memory=False, dtype={MATERIAL_COL: str})


def load_billing_frame(path=None) -> pd.DataFrame:
    """Load and clean the billing extract into a frame keyed by Grade x month."""
    df = _read_extract(find_source_file(path))
    df.columns = [str(c).strip() for c in df.columns]

    df["_date"] = pd.to_datetime(df[DATE_COL], format="%Y/%m/%d", errors="coerce")
    df["_qty"] = pd.to_numeric(df[QTY_COL], errors="coerce").fillna(0.0)
    df["_month"] = df["_date"].dt.to_period("M")

    df = df[~df[TYPE_COL].isin(EXCLUDED_TYPES)]
    df = df.dropna(subset=["_month"])

    # Drop the unfinished last month from any training signal
    return df[df["_month"] < df["_month"].max()]


def demand_series(df: pd.DataFrame = None, level: str = LEVEL_COL) -> dict:
    """Aggregate to one monthly tonnage series per grade (gaps filled with 0)."""
    if df is None:
        df = load_billing_frame()
    grouped = df.groupby([level, "_month"])["_qty"].sum()
    series_by_key = {}
    for key, group in grouped.groupby(level=0):
        months = group.index.get_level_values("_month")
        idx = pd.period_range(months.min(), months.max(), freq="M")
        series_by_key[str(key)] = (
            group.droplevel(0).reindex(idx, fill_value=0.0).astype(float)
        )
    return series_by_key


def pilot_series(df: pd.DataFrame = None) -> dict:
    """The four pilot grades with complete history (89 months)."""
    all_series = demand_series(df)
    return {name: all_series[name] for name in PILOT_GRADES if name in all_series}


def brent_monthly() -> pd.Series | None:
    """Monthly average Brent crude (USD/bbl), Period('M') index, or None.

    External regressor context for the ML candidates (lag features only -
    a consumer may use values up to its origin month, never the future).
    None when the FRED download is absent: every consumer must then train
    without the feature instead of failing.
    """
    path = DATA_DIR / "fred_brent.csv"
    if not path.exists():
        return None
    try:
        df = pd.read_csv(path)
        dates = pd.PeriodIndex(pd.to_datetime(df["observation_date"]), freq="M")
        vals = pd.to_numeric(df["POILBREUSDM"], errors="coerce")
        monthly = pd.Series(vals.to_numpy(), index=dates).groupby(level=0).mean().sort_index()
        return monthly.dropna() if len(monthly) else None
    except Exception:
        return None
