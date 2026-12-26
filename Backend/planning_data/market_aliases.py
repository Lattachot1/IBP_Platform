"""SAP market codes that fold into their combined product.

A combined spec ('400003-ST,WS') is ONE product in the master: SAP still
tracks the individual codes separately (stock batches, order lines), so
codespec_aliases() reads the catalog and returns {SAP code -> the
combined product it belongs to}; every import resolves an incoming code
through it before matching the product master. The combined code itself
is the master key and needs no mapping. The client's own product master
(planning_data.client_files) adds the codes the catalog does not have.
"""

import csv
import logging
import re

log = logging.getLogger("ibp.planning_data.market_aliases")

CATALOG_FILE = "product_codespec_effective.csv"


def codespec_aliases(path=None) -> dict:
    """{individual SAP code -> the combined product code it folds into}."""
    from forecasting.data import DATA_DIR

    default = path is None
    if default:
        path = DATA_DIR / CATALOG_FILE
    aliases: dict = {}
    try:
        with open(path, encoding="utf-8-sig", newline="") as fh:
            for row in csv.DictReader(fh):
                if (row.get("record_decision") or "").strip() != "use":
                    continue
                spec = re.sub(r"\s+", "", (row.get("code_spec") or "").strip().upper())
                if "," not in spec or "-" not in spec:
                    continue
                base, tail = spec.split("-", 1)
                for market in tail.split(","):
                    if market:
                        aliases.setdefault("%s-%s" % (base, market), combined_key(spec))
    except FileNotFoundError:
        pass                                   # no catalog on this machine: no aliases
    if default:
        for code, product in _master_aliases().items():
            aliases.setdefault(code, product)
    return aliases


def _master_aliases() -> dict:
    from planning_data import client_files

    try:
        master = client_files.load_master()
    except Exception as exc:
        log.warning("[Planning data] the product master workbook could not be read: %s", exc)
        return {}
    return master.aliases if master else {}


def combined_key(spec: str) -> str:
    """The master key of a combined spec: spaces collapsed ('400003-ST,WS')."""
    return re.sub(r"\s+", "", spec.upper())
