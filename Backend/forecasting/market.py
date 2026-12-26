"""What the client's files say besides demand: prices and shipping lanes.

Three parts come from DemandModel/:
- rawmat    the butadiene price forecast        (forecasting.rawmat)
- price     the selling price per grade         (forecasting.price)
- shipping  the shipping lanes of the customers (planning_data.shipping)

They are built together in a background thread, because reading the billing
extract is the slow step, and kept as plain JSON in .forecast-cache/ until a
file or the loading date of an order changes. A part whose file is missing
stays empty with the reason; the other parts and the rest of the platform
work without it.
"""

import hashlib
import json
import logging
import os
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Dict, Optional

from forecasting import data as billing_data
from forecasting.price import data as price_data

log = logging.getLogger("ibp.market")

CACHE_VERSION = 2               # bump after any change to one of the parts
PARTS = ("rawmat", "price", "shipping")

_lock = threading.Lock()        # one build at a time
_state: Dict[str, Any] = {"parts": {}, "problems": {}, "building": False, "built_at": None}


def get(part: str) -> Optional[dict]:
    return _state["parts"].get(part)


def problem(part: str) -> str:
    """Why a part is not there."""
    if _state["building"]:
        return "Prices and shipping lanes are being worked out from the client's files - try again in a minute"
    return _state["problems"].get(part) or "Not worked out yet"


def set_parts(parts: dict, problems: Optional[dict] = None, built_at: Optional[str] = None) -> None:
    """Replace every part at once: a finished build, the cache, or a test's own data."""
    _state.update(parts=dict(parts), problems=dict(problems or {}),
                  built_at=built_at or datetime.now(timezone.utc).isoformat())


def status() -> dict:
    """For /api/health."""
    if _state["building"]:
        return {"status": "building"}
    missing = {part: problem(part) for part in PARTS if get(part) is None}
    if len(missing) == len(PARTS):
        return {"status": "unavailable", "missing": missing}
    if missing:
        return {"status": "partly ready", "built_at": _state["built_at"], "missing": missing}
    return {"status": "ready", "built_at": _state["built_at"]}


# ----------------------------------------------------------------------------
# cache
# ----------------------------------------------------------------------------
def _cache_path() -> Path:
    engine = os.getenv("FORECAST_CACHE_PATH", "").strip()
    folder = Path(engine).parent if engine else Path(__file__).resolve().parents[1] / ".forecast-cache"
    return folder / "market.json"


def _orders() -> list:
    """The sales orders in use; none while the database is away."""
    from planning_data import store
    from planning_data.sql import StoreUnavailable

    try:
        return store.get_store().sales_orders()
    except StoreUnavailable:
        return []


def _fingerprint(orders: list) -> str:
    """Changes with the content of the files and with the orders' loading dates."""
    digest = hashlib.sha256(b"%d" % CACHE_VERSION)
    digest.update(repr(sorted((o.order_no, o.due_date.isoformat()) for o in orders)).encode())
    for find in (billing_data.find_source_file, price_data.find_bd_file):
        try:
            source = find()
        except FileNotFoundError:
            digest.update(b"missing")
            continue
        with open(source, "rb") as handle:
            for chunk in iter(lambda: handle.read(1 << 20), b""):
                digest.update(chunk)
    return digest.hexdigest()


def _load_cache(fingerprint: str) -> bool:
    try:
        cached = json.loads(_cache_path().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return False
    if cached.get("fingerprint") != fingerprint:
        return False
    set_parts(cached["parts"], built_at=cached["built_at"])
    return True


def _save_cache(fingerprint: str) -> None:
    path = _cache_path()
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        fresh = path.with_suffix(".tmp")
        fresh.write_text(json.dumps({"fingerprint": fingerprint, "parts": _state["parts"],
                                     "built_at": _state["built_at"]}), encoding="utf-8")
        fresh.replace(path)
    except (OSError, TypeError, ValueError) as exc:
        log.warning("[Market] results not cached: %s", exc)


# ----------------------------------------------------------------------------
# build
# ----------------------------------------------------------------------------
def _builders(orders: list) -> Dict[str, Callable[[], dict]]:
    from forecasting.price import service as price_service
    from forecasting.rawmat import service as rawmat_service
    from planning_data import shipping

    frames = []

    def billing():
        if not frames:
            frames.append(billing_data.load_billing_frame())
        return frames[0]

    return {
        "rawmat": rawmat_service.train_all,
        "price": lambda: price_service.train_all(billing=billing()),
        "shipping": lambda: shipping.lanes_from_billing(billing(), orders),
    }


def _build(orders: list) -> None:
    parts, problems = {}, {}
    for part, make in _builders(orders).items():
        try:
            parts[part] = make()
        except Exception as exc:
            problems[part] = str(exc)
            log.warning("[Market] %s: %s", part, exc)
    set_parts(parts, problems)
    log.info("[Market] worked out: %s", ", ".join(parts) or "nothing (no client files)")


def _refresh(force: bool) -> None:
    with _lock:
        _state["building"] = True
        try:
            orders = _orders()
            fingerprint = _fingerprint(orders)
            if not force and _load_cache(fingerprint):
                log.info("[Market] prices and shipping lanes loaded from cache")
                return
            _build(orders)
            if not _state["problems"]:          # a part that failed is tried again at the next start
                _save_cache(fingerprint)
        finally:
            _state["building"] = False


def refresh(background: bool = True, force: bool = False) -> None:
    """Load the cached parts, or build them when a file has changed (`force`: in any case)."""
    if background:
        _state["building"] = True
        threading.Thread(target=_refresh, args=(force,), name="market-build", daemon=True).start()
    else:
        _refresh(force)
