"""
Raw-material (butadiene) price forecasting package.

Ported from the model-service on feature/butadiene-price-forecast. The
/api/v1/raw-material-price/forecast contract is the original one.

- data.py     monthly BD FOB SE Asia history (shared loader with the price engine)
- models.py   candidates: random walk, drift, ETS (log), mean reversion, seasonal ETS
- service.py  backtest, champion, quantile bands, scenario paths
Trained and cached by forecasting.market, served by api/prices.py.
"""
