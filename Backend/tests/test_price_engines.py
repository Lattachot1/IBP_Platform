"""Butadiene and selling price engines, on made-up files in the client's layout."""

import numpy as np
import pandas as pd
import pytest

from forecasting import data as billing_data
from forecasting.price import data as price_data
from forecasting.price import models as price_models
from forecasting.price import service as price_service
from forecasting.rawmat import models as rawmat_models
from forecasting.rawmat import service as rawmat_service
from synthetic_files import GRADES, N_MONTHS, RARE_GRADE, RARE_PRICE


# ----------------------------------------------------------------------------
# reading the files
# ----------------------------------------------------------------------------
def test_the_butadiene_price_is_the_monthly_mean_of_the_mid_assessment(synthetic_files):
    monthly = price_data.load_bd_monthly(synthetic_files["butadiene"])
    assert len(monthly) == N_MONTHS
    assert np.allclose(monthly.values, synthetic_files["prices"].values)        # high assessments ignored
    assert monthly.index[-1] < pd.Timestamp.today().to_period("M")


def test_the_selling_price_is_rebuilt_from_every_currency(synthetic_files):
    prices = price_data.price_series(billing_data.load_billing_frame(synthetic_files["billing"]))
    assert set(prices) == set(GRADES)
    frame = prices[GRADES[0]]
    assert len(frame) == N_MONTHS                                               # without the month just begun
    assert frame["qty"].iloc[-1] < 1500 and frame["docs"].iloc[-1] == 3         # no void or unposted lines
    made = 500 + synthetic_files["prices"].shift(1).bfill()
    assert (frame["fob_price"] - made.values).abs().mean() < 25                 # the noise is 20 USD/t
    assert 1.02 < (frame["net_price"] / frame["fob_price"]).mean() < 1.04


def test_a_grade_without_a_model_keeps_its_last_price(price_engines, synthetic_files):
    last = price_engines["price"]["last_prices"]
    assert set(last) == {RARE_GRADE} and RARE_GRADE not in price_engines["price"]["grades"]
    assert last[RARE_GRADE]["price"] == pytest.approx(RARE_PRICE)
    # a sample delivery is not a price
    billing = billing_data.load_billing_frame(synthetic_files["billing"])
    billing.loc[billing["Grade"] == RARE_GRADE, "_qty"] = 1.0
    assert price_data.last_prices(billing) == {}


# ----------------------------------------------------------------------------
# selling price
# ----------------------------------------------------------------------------
def test_the_pass_through_model_wins_when_the_price_follows_butadiene(price_engines):
    for info in price_engines["price"]["grades"].values():
        assert info["champion"] in (price_models.PASS_THROUGH, price_models.ENSEMBLE)
        assert info["mape"] < info["naive_mape"]
        assert info["folds"] == price_service.FOLD_MONTHS
        assert info["holdout_folds"] == price_service.HOLDOUT_FOLDS
        assert set(info["leaderboard"]) == set(price_models.MODEL_NAMES)
        # the price of last month is itself butadiene of two months ago plus a
        # constant, so the fit can only pin down the sum of those two weights
        assert 0.7 < info["coef"][1] < 1.3
        assert abs(info["coef"][2] + info["coef"][3]) < 0.3


def test_the_price_band_never_narrows_with_distance(price_engines):
    info = price_engines["price"]["grades"][GRADES[0]]
    out = price_service.forecast(info, 6)
    assert out["periods"][0] == str(pd.Period(info["trained_through"], freq="M") + 1)
    assert all(low <= mid <= high for low, mid, high in zip(out["lower"], out["forecast"], out["upper"]))
    widths = [(high - low) / mid for low, mid, high in zip(out["lower"], out["forecast"], out["upper"])]
    assert all(later >= earlier - 1e-6 for earlier, later in zip(widths, widths[1:]))


def test_a_butadiene_scenario_acts_from_the_second_month(price_engines):
    info = price_engines["price"]["grades"][GRADES[0]]
    base, high = price_service.forecast(info, 4), price_service.forecast(info, 4, 20.0)
    assert high["bd_path"][0] == pytest.approx(info["bd_last"] * 1.2, rel=1e-6)
    assert high["forecast"][0] == pytest.approx(base["forecast"][0])
    assert high["forecast"][1] > base["forecast"][1] and high["forecast"][3] > base["forecast"][3]
    # a short path is held at its last value
    assert price_service.forecast(info, 4, 0.0, [1500.0, 1600.0])["bd_path"] == [1500.0, 1600.0, 1600.0, 1600.0]
    assert len(price_service.forecast(info, 99)["forecast"]) == price_service.MAX_HORIZON


# ----------------------------------------------------------------------------
# butadiene
# ----------------------------------------------------------------------------
def test_the_butadiene_forecast_keeps_its_contract(price_engines):
    engine = price_engines["rawmat"]
    rawmat_service.validate_artifact(engine)
    assert engine["symbol"] == "PA0033242" and engine["unit"] == "USD/t"
    assert len(engine["forecasts"]) == rawmat_service.MAX_HORIZON
    for row in engine["forecasts"]:
        assert row["p025"] <= row["p10"] <= row["p50"] <= row["p90"] <= row["p975"]
        assert (row["best_purchase_case"], row["base_case"], row["worst_purchase_case"]) == (row["p10"], row["p50"], row["p90"])
    widths = [(row["p90"] - row["p10"]) / row["point"] for row in engine["forecasts"]]
    assert all(later >= earlier - 1e-9 for earlier, later in zip(widths, widths[1:]))


def test_the_champion_is_chosen_without_the_hold_out(price_engines):
    engine = price_engines["rawmat"]
    assert set(engine["leaderboard"]) == set(rawmat_models.MODEL_NAMES)
    assert engine["select_folds"] == rawmat_service.FOLD_MONTHS - rawmat_service.HOLDOUT_FOLDS
    best = min(row["mae_select"] for row in engine["leaderboard"].values())
    assert engine["leaderboard"][engine["champion"]]["mae_select"] == best
    assert 0.0 <= engine["interval"]["coverage_p10_p90_holdout"] <= 1.0


def test_the_scenario_paths_are_the_quantiles(price_engines):
    engine = price_engines["rawmat"]
    low, base, high = (rawmat_service.scenario_path(engine, case, 6) for case in ("low", "base", "high"))
    assert all(a <= b <= c for a, b, c in zip(low, base, high))
    assert high[0] == engine["forecasts"][0]["p90"]
    assert rawmat_service.scenario_path(engine, "flat", 3) == []
    with pytest.raises(ValueError):
        rawmat_service.scenario_path(engine, "nope", 3)


def test_a_forecast_with_crossed_quantiles_is_refused(price_engines):
    broken = dict(price_engines["rawmat"], forecasts=[{"horizon": 1, "p025": 5, "p10": 4, "p50": 3, "p90": 2, "p975": 1}])
    with pytest.raises(ValueError):
        rawmat_service.validate_artifact(broken)
