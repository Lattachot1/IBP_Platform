"""API models for POST /api/v1/optimize.

The shapes here are the contract between the Next.js /optimize page and
the optimizer. They are stable across phases: the Phase 2 CP-SAT engine
must fill exactly this response.
"""

from datetime import date
from typing import Annotated, Dict, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, model_validator

# A grade's demand in tons (0 allowed); the values land in CP-SAT as integer
# upper bounds, so a negative one would crash the model build — 422 instead.
Tons = Annotated[float, Field(ge=0)]
MonthlyTons = Annotated[float, Field(ge=0, allow_inf_nan=False)]
MAX_HORIZON_DAYS = 190


Pair = Literal["RX1-2", "RX3-4"]


class InitialState(BaseModel):
    """Plant state on the first day of the plan."""

    grade: str = "BR150"        # grade currently in production
    remain_days: int = Field(default=2, ge=0)   # min-run days still owed
    rx12_age: int = Field(default=54, ge=0)     # RX1-2 age in production days
    rx34_age: int = Field(default=0, ge=0)      # RX3-4 age in production days


# ---- what-if changes to a plan from the planning data (optimization/changes.py) ----

class _Change(BaseModel):
    model_config = ConfigDict(extra="forbid")


class PlantStop(_Change):
    """Nothing is made from `start` on for `days` days."""

    start: date
    days: int = Field(ge=1, le=60)
    pair: Optional[Pair] = None         # one reactor pair; None = the whole plant


class OrderChange(_Change):
    """An open order the customer moves or resizes."""

    order_no: str
    item_no: int
    due_date: Optional[date] = None
    tons: Optional[MonthlyTons] = None  # still to ship after the change; 0 cancels the order


class NewOrder(_Change):
    material_no: str
    tons: float = Field(gt=0, allow_inf_nan=False)
    due_date: date
    ship_to: Optional[str] = None


class DemandChange(_Change):
    """More or less monthly demand than the forecast."""

    pct: float = Field(ge=-100, le=300, allow_inf_nan=False)
    group: Optional[str] = None         # one product group; None = all


class ButadieneDelivery(_Change):
    date: date
    tons: MonthlyTons


class ButadieneSupply(_Change):
    """Butadiene the plant can use: what is in the tanks on the first day and what arrives."""

    stock_tons: MonthlyTons
    deliveries: List[ButadieneDelivery] = Field(default_factory=list)
    # Evaluating a schedule only: True = the plant runs at full rate until the
    # tanks are empty, as when nobody saw the shortage coming. False = it
    # saves butadiene for the output that is needed most, like a new plan.
    run_until_empty: bool = False


class PlanChanges(_Change):
    plant_stops: List[PlantStop] = Field(default_factory=list)
    order_changes: List[OrderChange] = Field(default_factory=list)
    new_orders: List[NewOrder] = Field(default_factory=list)
    demand: List[DemandChange] = Field(default_factory=list)
    qc_days: Optional[int] = Field(default=None, ge=0, le=30)
    butadiene: Optional[ButadieneSupply] = None     # None = never short


class ManualCampaign(BaseModel):
    grade: str
    days: int = Field(ge=1, le=MAX_HORIZON_DAYS)


class OptimizeRequest(BaseModel):
    horizon_days: int = Field(default=28, ge=7, le=MAX_HORIZON_DAYS)   # max fits 6 calendar months
    start_date: str = ""        # ISO date; "" = next Monday
    objective: str = "maximize_fulfilled"
    demand: Optional[Dict[str, Tons]] = None   # tons per grade; None = defaults
    holidays: List[str] = Field(default_factory=list)   # ISO dates, company holidays
    time_limit_s: int = Field(default=30, ge=5, le=300)
    # Solver search workers: 8 is fast, 1 is deterministic (the self-test
    # pins 1 so a plan never varies with machine load). None = default 8.
    num_search_workers: Optional[int] = Field(default=None, ge=1, le=8)
    initial: InitialState = Field(default_factory=InitialState)
    # Plan per product from the planning data (stock, QC lots, open orders,
    # monthly forecast) instead of `demand`; see optimization/planning.py
    use_planning_data: bool = False
    # Tons per product (SAP material) for the groups the planner broke down;
    # each such group's demand becomes the sum of its products. Ignored with
    # use_planning_data. See optimization/product_split.py
    product_demand: Optional[Dict[str, Tons]] = None
    # Month start -> material number -> total demand for this plan. Missing cells use
    # actual orders only. None preserves the saved-forecast planning flow.
    monthly_product_demand: Optional[Dict[date, Dict[str, MonthlyTons]]] = None
    # A plan opened after it was saved: orders that have grown past a target raise it,
    # and products that are gone are left out. False refuses such targets (422).
    demand_at_least_orders: bool = False
    # What-if: the same plan with these changes; the planning data stays as it is
    changes: Optional[PlanChanges] = None
    # A known schedule for the same days (sum of days == horizon_days): the solver
    # starts from it, so with the same rules its answer is never worse.
    start_from: Optional[List[ManualCampaign]] = None

    @model_validator(mode="after")
    def _changes_need_the_planning_data(self):
        if self.changes is not None and not self.use_planning_data:
            raise ValueError("changes need use_planning_data")
        return self


# ---- hand-edited plan (editable Gantt) → POST /api/v1/optimize/evaluate ----

class ManualCleaning(BaseModel):
    pair: Pair
    start: int = Field(ge=0, le=MAX_HORIZON_DAYS - 1)   # day index within the horizon


class PairSegment(BaseModel):
    """From day `offset` of campaign `campaign` on, BR grades run on `pair`
    (until the next segment). Anchored to campaigns so the assignment
    follows them through edits. A pair that is cleaning, or that would
    exceed its age limit, hands over to the other pair automatically."""

    campaign: int = Field(ge=0, le=MAX_HORIZON_DAYS - 1)
    offset: int = Field(default=0, ge=0, le=MAX_HORIZON_DAYS - 1)
    pair: Pair


class EvaluateRequest(OptimizeRequest):
    """Same scope as OptimizeRequest plus the draft to check. The campaigns
    must fill the horizon exactly (sum of days == horizon_days)."""

    campaigns: List[ManualCampaign]
    cleanings: List[ManualCleaning] = Field(default_factory=list)
    pair_plan: List[PairSegment] = Field(default_factory=list)
    # Place the cleanings and choose the running pair for these campaigns
    # (`cleanings` then only says where they are now). When no reactor plan
    # fits, the given one stays and the checks say what is wrong.
    arrange_reactors: bool = False
