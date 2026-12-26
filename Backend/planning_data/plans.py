"""Saved production plans, and the one the factory works to: the current plan.

A saved plan is the request it was made from and its schedule. Its figures
are worked out again whenever it is opened, from the stock and the orders of
that moment; `kpis` keeps the figures it had when it was saved, so a page can
show what has changed since.

Plans live in dbo.ProductionPlans when a database is configured. Without one
they are kept in a JSON file on this machine, so they survive a restart
(IBP_LOCAL_STORE names the folder; empty = in memory only).
"""

import json
import logging
import os
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import List, Optional

from pydantic import BaseModel, ConfigDict, Field, ValidationError

import database
from planning_data.products import DEFAULT_EDITOR
from planning_data.sql import connection, utc

log = logging.getLogger("ibp.planning_data.plans")

LOCAL_FOLDER = Path(__file__).resolve().parents[1] / ".local-store"
KEEP = 50               # older plans are dropped, never the current one


class PlanNotFound(LookupError):
    """No saved plan with that number."""


class CurrentPlan(ValueError):
    """The current plan cannot be deleted: another plan has to take over first."""


class NewPlan(BaseModel):
    """A plan ready to be saved."""

    model_config = ConfigDict(str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=100)
    note: Optional[str] = Field(default=None, max_length=500)
    request: dict           # optimization.schemas.OptimizeRequest
    draft: dict             # campaigns, cleanings and pair_plan of EvaluateRequest
    kpis: dict              # figures on the day it was saved
    current: bool = False
    saved_by: str = Field(default=DEFAULT_EDITOR, min_length=1, max_length=50)


class SavedPlan(NewPlan):
    plan_id: int
    saved_at: datetime


# ----------------------------------------------------------------------------
# Without a database: a JSON file, or memory only
# ----------------------------------------------------------------------------
class LocalPlanStore:
    def __init__(self, path: Optional[Path] = None):
        self._lock = threading.Lock()
        self._path = path
        self._plans: List[SavedPlan] = self._read()         # oldest first

    def _read(self) -> List[SavedPlan]:
        if self._path is None or not self._path.exists():
            return []
        try:
            return [SavedPlan.model_validate(row) for row in json.loads(self._path.read_text(encoding="utf-8"))]
        except (OSError, ValueError, ValidationError) as exc:
            aside = self._path.with_suffix(".unreadable.json")
            log.warning("[Plans] %s cannot be read (%s): starting without saved plans, the file is kept as %s",
                        self._path, exc, aside.name)
            self._path.replace(aside)
            return []

    def _write(self, plans: List[SavedPlan]) -> None:
        if self._path is not None:
            self._path.parent.mkdir(parents=True, exist_ok=True)
            fresh = self._path.with_suffix(".tmp")
            fresh.write_text(json.dumps([p.model_dump(mode="json") for p in plans]), encoding="utf-8")
            fresh.replace(self._path)
        self._plans = plans

    def list(self) -> List[SavedPlan]:
        with self._lock:
            return list(reversed(self._plans))

    def get(self, plan_id: int) -> SavedPlan:
        with self._lock:
            return self._find(plan_id)

    def _find(self, plan_id: int) -> SavedPlan:
        for plan in self._plans:
            if plan.plan_id == plan_id:
                return plan
        raise PlanNotFound(plan_id)

    def current(self) -> Optional[SavedPlan]:
        with self._lock:
            return next((p for p in self._plans if p.current), None)

    def add(self, new: NewPlan) -> SavedPlan:
        with self._lock:
            number = max((p.plan_id for p in self._plans), default=0) + 1
            saved = SavedPlan(**new.model_dump(), plan_id=number, saved_at=datetime.now(timezone.utc))
            plans = [p.model_copy(update={"current": False}) if saved.current else p for p in self._plans] + [saved]
            spare = [p.plan_id for p in plans if not p.current][:max(0, len(plans) - KEEP)]
            self._write([p for p in plans if p.plan_id not in spare])
            return saved

    def make_current(self, plan_id: int) -> SavedPlan:
        with self._lock:
            self._find(plan_id)
            self._write([p.model_copy(update={"current": p.plan_id == plan_id}) for p in self._plans])
            return self._find(plan_id)

    def delete(self, plan_id: int) -> None:
        with self._lock:
            if self._find(plan_id).current:
                raise CurrentPlan("This is the current plan: make another plan the current one first")
            self._write([p for p in self._plans if p.plan_id != plan_id])


# ----------------------------------------------------------------------------
# MS SQL store (dbo.ProductionPlans)
# ----------------------------------------------------------------------------
COLUMNS = ("PlanID", "Name", "Note", "RequestJson", "DraftJson", "KpisJson", "IsCurrent", "SavedAt", "SavedBy")
_SELECT_SQL = "SELECT %s FROM dbo.ProductionPlans" % ", ".join(COLUMNS)
_CLEAR_CURRENT_SQL = "UPDATE dbo.ProductionPlans SET IsCurrent = 0 WHERE IsCurrent = 1;"


def _connection():
    return connection(passthrough=(PlanNotFound, CurrentPlan))


def _from_row(row: dict) -> SavedPlan:
    return SavedPlan(
        plan_id=row["PlanID"], name=row["Name"], note=row["Note"], request=json.loads(row["RequestJson"]),
        draft=json.loads(row["DraftJson"]), kpis=json.loads(row["KpisJson"]), current=bool(row["IsCurrent"]),
        saved_at=utc(row["SavedAt"]), saved_by=row["SavedBy"],
    )


class SqlPlanStore:
    def _one(self, cursor, plan_id: int) -> SavedPlan:
        cursor.execute(_SELECT_SQL + " WHERE PlanID = %s;", (plan_id,))
        row = cursor.fetchone()
        if row is None:
            raise PlanNotFound(plan_id)
        return _from_row(row)

    def list(self) -> List[SavedPlan]:
        with _connection() as conn, conn.cursor(as_dict=True) as cursor:
            cursor.execute(_SELECT_SQL + " ORDER BY PlanID DESC;")
            return [_from_row(row) for row in cursor.fetchall()]

    def get(self, plan_id: int) -> SavedPlan:
        with _connection() as conn, conn.cursor(as_dict=True) as cursor:
            return self._one(cursor, plan_id)

    def current(self) -> Optional[SavedPlan]:
        with _connection() as conn, conn.cursor(as_dict=True) as cursor:
            cursor.execute(_SELECT_SQL + " WHERE IsCurrent = 1 ORDER BY PlanID DESC;")
            row = cursor.fetchone()
        return _from_row(row) if row else None

    def add(self, new: NewPlan) -> SavedPlan:
        with _connection() as conn, conn.cursor(as_dict=True) as cursor:
            if new.current:
                cursor.execute(_CLEAR_CURRENT_SQL)
            cursor.execute(
                "INSERT INTO dbo.ProductionPlans (Name, Note, RequestJson, DraftJson, KpisJson, IsCurrent, SavedBy) "
                "OUTPUT INSERTED.PlanID VALUES (%s, %s, %s, %s, %s, %s, %s);",
                (new.name, new.note, json.dumps(new.request), json.dumps(new.draft), json.dumps(new.kpis),
                 1 if new.current else 0, new.saved_by))
            saved = self._one(cursor, cursor.fetchone()["PlanID"])
            cursor.execute("DELETE FROM dbo.ProductionPlans WHERE IsCurrent = 0 AND PlanID NOT IN "
                           "(SELECT TOP (%s) PlanID FROM dbo.ProductionPlans ORDER BY PlanID DESC);", (KEEP,))
            conn.commit()
        return saved

    def make_current(self, plan_id: int) -> SavedPlan:
        with _connection() as conn, conn.cursor(as_dict=True) as cursor:
            self._one(cursor, plan_id)
            cursor.execute(_CLEAR_CURRENT_SQL)
            cursor.execute("UPDATE dbo.ProductionPlans SET IsCurrent = 1 WHERE PlanID = %s;", (plan_id,))
            saved = self._one(cursor, plan_id)
            conn.commit()
        return saved

    def delete(self, plan_id: int) -> None:
        with _connection() as conn, conn.cursor(as_dict=True) as cursor:
            if self._one(cursor, plan_id).current:
                raise CurrentPlan("This is the current plan: make another plan the current one first")
            cursor.execute("DELETE FROM dbo.ProductionPlans WHERE PlanID = %s;", (plan_id,))
            conn.commit()


# ----------------------------------------------------------------------------
# Store selection
# ----------------------------------------------------------------------------
_sql_store = SqlPlanStore()
_local_store: Optional[LocalPlanStore] = None
_local_lock = threading.Lock()


def _plan_file() -> Optional[Path]:
    folder = os.getenv("IBP_LOCAL_STORE", str(LOCAL_FOLDER)).strip()
    if not folder:
        return None
    # real and sample data have different products: a plan of one means nothing to the other
    from planning_data import products

    return Path(folder) / ("plans.json" if products.memory_store().source == "client_files" else "plans-sample.json")


def get_store():
    """dbo.ProductionPlans when a database is configured, otherwise the local store."""
    global _local_store
    if database.is_configured():
        return _sql_store
    with _local_lock:
        if _local_store is None:
            _local_store = LocalPlanStore(_plan_file())
        return _local_store


def set_local_store(replacement: Optional[LocalPlanStore]) -> None:
    global _local_store
    with _local_lock:
        _local_store = replacement
