"""
Sale-price forecasting package (monthly realized selling price per grade).

Layout mirrors the demand package:
- data.py     billing -> monthly FOB/net price per grade, plus the BD driver
- models.py   candidate models (naive, ETS, BD pass-through, ensemble)
- service.py  backtest, champion selection, intervals, forecast
Trained and cached by forecasting.market, served by api/prices.py.
"""
