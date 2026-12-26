"""Tests never read the client's files.

Without this, a machine that has them in DemandModel/ would run the tests on
real stock and orders instead of the sample data they expect (CI has none).
Set before the app is imported: forecasting.data reads the folder once.
Plans saved by a test stay in memory.
"""

import os
import tempfile

os.environ["DEMAND_DATA_DIR"] = os.path.join(tempfile.gettempdir(), "ibp-tests-without-client-files")
os.environ["IBP_SAMPLE_DATA"] = "1"
os.environ["IBP_LOCAL_STORE"] = ""
os.environ.pop("DEMAND_DATA_PATH", None)

import pytest  # noqa: E402  (after the environment is set)


@pytest.fixture(scope="session")
def synthetic_files(tmp_path_factory):
    """Paths of a made-up billing extract and butadiene price history."""
    import synthetic_files as files

    folder = tmp_path_factory.mktemp("client-files")
    months = files.complete_months()
    prices = files.butadiene(months)
    files.write_butadiene(folder / "bd_price_history.xlsx", prices)
    files.write_billing(folder / "sale_billing.csv", months, prices)
    return {"billing": folder / "sale_billing.csv", "butadiene": folder / "bd_price_history.xlsx", "prices": prices}


@pytest.fixture(scope="session")
def price_engines(synthetic_files):
    """The butadiene and selling price engines trained on those files."""
    from forecasting.price import service as price_service
    from forecasting.rawmat import service as rawmat_service

    return {"rawmat": rawmat_service.train_all(synthetic_files["butadiene"]),
            "price": price_service.train_all(synthetic_files["billing"], synthetic_files["butadiene"])}
