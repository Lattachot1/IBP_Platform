"""Prices and shipping lanes from the client's files (forecasting.market).

- /raw-material-price/*   butadiene: history, P10/P50/P90 forecast, model comparison
- /price/*                selling price per grade along a butadiene price path
- /economics              both per plant group and month, for valuing a plan
- /shipping/lanes         where the ship-to codes are and how long goods travel

Everything answers 503 with the reason while the files are read, or when the
file a part needs is not there.
"""

from typing import Dict, List

from fastapi import APIRouter, HTTPException, Query

from forecasting import market
from forecasting.price import service as price_service
from forecasting.rawmat import data as rawmat_data
from forecasting.rawmat import service as rawmat_service

router = APIRouter(prefix="/api/v1", tags=["prices and shipping"])

SCENARIO_HELP = (
    "flat = butadiene stays at its last price, shifted by bd_change_pct; "
    "low / base / high = the P10 / P50 / P90 path of the butadiene forecast"
)


def _part(name: str) -> dict:
    part = market.get(name)
    if part is None:
        raise HTTPException(status_code=503, detail=market.problem(name))
    return part


# ----------------------------------------------------------------------------
# butadiene
# ----------------------------------------------------------------------------
@router.get("/raw-material-price/forecast")
def handle_butadiene_forecast(symbol: str = rawmat_data.SYMBOL,
                              horizon_months: int = Query(default=4, ge=1, le=rawmat_service.MAX_HORIZON)) -> dict:
    """Butadiene price per month: P10 / P50 / P90 purchasing cases."""
    engine = _part("rawmat")
    if symbol != engine["symbol"]:
        raise HTTPException(status_code=404, detail={"error": f"No price history for {symbol}", "available": [engine["symbol"]]})
    return rawmat_service.forecast_response(engine, horizon_months)


@router.get("/raw-material-price/history")
def handle_butadiene_history() -> dict:
    engine = _part("rawmat")
    return {"symbol": engine["symbol"], "unit": engine["unit"], "last_month": engine["last_month"], "months": engine["history"]}


@router.get("/raw-material-price/models")
def handle_butadiene_models() -> dict:
    """Mean absolute error per horizon of every model tried, the one in use flagged."""
    engine = _part("rawmat")
    return {
        "forecast_origin": engine["forecast_origin"],
        "champion": engine["champion"],
        "protocol": engine["protocol"],
        "interval": {key: value for key, value in engine["interval"].items() if key != "table"},
        "models": rawmat_service.leaderboard_rows(engine),
    }


# ----------------------------------------------------------------------------
# selling price
# ----------------------------------------------------------------------------
def _butadiene_by_month(engine: dict, scenario: str) -> Dict[str, float]:
    """{month: USD/t}: what was paid so far, then the P10 / P50 / P90 path."""
    months = {row["period"]: row["value"] for row in engine["history"]}
    path = rawmat_service.scenario_path(engine, scenario, rawmat_service.MAX_HORIZON)
    months.update((row["target_month"][:7], value) for row, value in zip(engine["forecasts"], path))
    return months


def _path_after(month: str, butadiene: Dict[str, float]) -> List[float]:
    """The butadiene price of every month after `month`, as the price model takes it."""
    following = [value for period, value in sorted(butadiene.items()) if period > month]
    return following[:price_service.MAX_HORIZON]


def _grade(engine: dict, product_id) -> tuple:
    grades = engine["grades"]
    if product_id is None:
        product_id = next(iter(grades))
    if product_id not in grades:
        raise HTTPException(status_code=404, detail={"error": "unknown product_id", "available": sorted(grades)})
    return product_id, grades[product_id]


@router.get("/price/models")
def handle_price_models() -> dict:
    """The model in use per grade and its error in the backtest."""
    engine = _part("price")
    about = {key: engine[key] for key in ("trained_at", "target", "bd_symbol", "bd_last_month", "bd_last", "protocol")}
    return {**about, "models": price_service.leaderboard_rows(engine)}


@router.get("/price/history")
def handle_price_history(product_id: str = Query(default=None)) -> dict:
    """Monthly selling price, tons and butadiene price of one grade."""
    product_id, info = _grade(_part("price"), product_id)
    return {"product_id": product_id, "trained_through": info["trained_through"], "months": info["history"],
            "avg_price": round(info["avg_price"], 1), "last_price": round(info["last_price"], 1)}


@router.get("/price/forecast")
def handle_price_forecast(
    product_id: str = Query(default=None),
    horizon_months: int = Query(default=3, ge=1, le=price_service.MAX_HORIZON),
    bd_change_pct: float = Query(default=0.0, ge=-90.0, le=300.0, allow_inf_nan=False),
    bd_scenario: str = Query(default="flat", description=SCENARIO_HELP),
) -> dict:
    """Selling price of one grade (USD/t) with an 80% band, along a butadiene price path."""
    if bd_scenario not in rawmat_service.SCENARIOS:
        raise HTTPException(status_code=400, detail=f"bd_scenario must be one of {list(rawmat_service.SCENARIOS)}")
    engine = _part("price")
    product_id, info = _grade(engine, product_id)
    path = None
    if bd_scenario != "flat":
        path = _path_after(info["trained_through"], _butadiene_by_month(_part("rawmat"), bd_scenario))
    return {
        "product_id": product_id,
        "basis": engine["target"],
        "trained_through": info["trained_through"],
        "horizon_months": horizon_months,
        "bd_change_pct": bd_change_pct,
        "bd_scenario": bd_scenario,
        "bd_last": info["bd_last"],
        "bd_last_month": engine["bd_last_month"],
        **price_service.forecast(info, horizon_months, bd_change_pct, path),
        "interval": {"level_pct": info["interval_level_pct"], "coverage_empirical": info["coverage_empirical"]},
        "metrics": {key: info[key] for key in ("mape", "mape_holdout", "naive_mape", "mape_h")},
        "note": "Month 1 uses the last known butadiene price; the scenario applies from month 2 onward.",
    }


# ----------------------------------------------------------------------------
# valuing a plan
# ----------------------------------------------------------------------------
def _group_prices(engine: dict, butadiene: Dict[str, float], groups: List[str]) -> Dict[str, Dict[str, float]]:
    """{plant group: {month: USD/t}} of the grades with a price model."""
    from planning_data.engine_forecast import group_of_grade

    out = {}
    for grade, info in engine["grades"].items():
        group = group_of_grade(grade, groups)
        if group:
            made = price_service.forecast(info, price_service.MAX_HORIZON, 0.0, _path_after(info["trained_through"], butadiene))
            out[group] = dict(zip(made["periods"], made["forecast"]))
    return out


@router.get("/economics")
def handle_economics(bd_change_pct: float = Query(default=0.0, ge=-90.0, le=300.0, allow_inf_nan=False)) -> dict:
    """Selling price per plant group and butadiene price per month, in USD/t.

    The cases low / base / high follow the P10 / P50 / P90 path of the
    butadiene forecast; `bd_change_pct` adds 'changed', the base path moved
    by that much. The selling price follows butadiene with its usual delay.
    A group in `held_prices` has no price model: its last price is held.
    """
    from optimization.engine import _load_config
    from planning_data.engine_forecast import group_of_grade

    rawmat, engine, config = _part("rawmat"), _part("price"), _load_config()
    groups = list(config["grades"])
    paths = {case: _butadiene_by_month(rawmat, case) for case in rawmat_service.SCENARIO_QUANTILE}
    months = [row["target_month"][:7] for row in rawmat["forecasts"]]
    if bd_change_pct:
        moved = 1 + bd_change_pct / 100
        paths["changed"] = {month: value * moved if month in months else value for month, value in paths["base"].items()}
    cases = {case: {"butadiene": {month: round(path[month], 2) for month in months},
                    "price": _group_prices(engine, path, groups)} for case, path in paths.items()}
    held = {group_of_grade(grade, groups): last for grade, last in engine["last_prices"].items()}
    held = {group: last for group, last in held.items() if group and group not in cases["base"]["price"]}
    for case in cases.values():
        case["price"].update((group, {month: last["price"] for month in months}) for group, last in held.items())
    return {
        "months": months,
        "last_month": rawmat["last_month"],
        "last_butadiene": rawmat["last_value"],
        "butadiene_per_ton": float(config["butadiene"]["tons_per_ton"]),
        "bd_change_pct": bd_change_pct,
        "cases": cases,
        "held_prices": held,
    }


# ----------------------------------------------------------------------------
# shipping lanes, reading the files again
# ----------------------------------------------------------------------------
@router.get("/shipping/lanes")
def handle_shipping_lanes() -> dict:
    """Per ship-to code: country, place, usual and slow transit days, freight."""
    return _part("shipping")


@router.post("/prices/refresh", status_code=202)
def handle_refresh() -> dict:
    """Read the client's files again and rebuild prices and shipping lanes in the background."""
    market.refresh(force=True)
    return market.status()
