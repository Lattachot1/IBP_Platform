"""Saved production plans and the current plan every page works from.

Opening a plan works its figures out again from today's stock and orders
(optimization.manual.evaluate), so all pages show the same plan and the same
numbers. The solver is not involved.
"""

import logging
from typing import List, Optional

from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, Field

from optimization import manual
from optimization.schemas import EvaluateRequest, ManualCampaign, ManualCleaning, OptimizeRequest, PairSegment
from planning_data import plans
from planning_data.plans import CurrentPlan, NewPlan, PlanNotFound, SavedPlan
from planning_data.products import DEFAULT_EDITOR
from planning_data.sql import StoreUnavailable

log = logging.getLogger("ibp.api.plans")

router = APIRouter(prefix="/api/v1/plans", tags=["plans"])


class PlanDraft(BaseModel):
    campaigns: List[ManualCampaign]
    cleanings: List[ManualCleaning] = Field(default_factory=list)
    pair_plan: List[PairSegment] = Field(default_factory=list)


class PlanToSave(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    note: Optional[str] = Field(default=None, max_length=500)
    request: OptimizeRequest
    draft: PlanDraft
    current: bool = False           # also make it the current plan
    saved_by: str = Field(default=DEFAULT_EDITOR, min_length=1, max_length=50)


class OpenPlan(BaseModel):
    """A saved plan with its figures as of now; `problem` says why there are none."""

    plan: Optional[SavedPlan] = None
    result: Optional[dict] = None
    problem: Optional[str] = None


def _unavailable(action: str) -> HTTPException:
    log.exception("[Database] Plans: %s", action)
    return HTTPException(status_code=503, detail="Database unavailable: %s" % action)


def _not_found(plan_id: int) -> HTTPException:
    return HTTPException(status_code=404, detail="There is no saved plan %d" % plan_id)


def _evaluate(request: dict, draft: dict) -> dict:
    return manual.evaluate(EvaluateRequest.model_validate({**request, **draft}).model_dump())


def headline(result: dict) -> dict:
    """The figures a list of plans shows."""
    figures = {key: result["kpis"][key] for key in ("total_tons", "changeover_days")}
    figures["conflicts"] = result["conflicts"]
    figures.update((result.get("planning") or {}).get("kpis") or {})
    return figures


def _open(plan: Optional[SavedPlan]) -> OpenPlan:
    if plan is None:
        return OpenPlan()
    try:
        return OpenPlan(plan=plan, result=_evaluate(plan.request, plan.draft))
    except StoreUnavailable:
        raise
    except ValueError as exc:       # e.g. a grade that has left plant_config.yaml
        return OpenPlan(plan=plan, problem=str(exc))


@router.get("", response_model=List[SavedPlan])
def handle_list_plans() -> List[SavedPlan]:
    """Every saved plan, newest first, with the figures it had when it was saved."""
    try:
        return plans.get_store().list()
    except StoreUnavailable:
        raise _unavailable("could not load the saved plans")


@router.post("", response_model=SavedPlan, status_code=201)
def handle_save_plan(plan: PlanToSave) -> SavedPlan:
    """Save a schedule; `current` also makes it the plan every page works from."""
    # The plan is opened again on later days, when orders may have grown past its demand targets
    request = plan.request.model_copy(update={"demand_at_least_orders": True}).model_dump(mode="json")
    draft = plan.draft.model_dump(mode="json")
    try:
        figures = headline(_evaluate(request, draft))
        return plans.get_store().add(NewPlan(
            name=plan.name, note=plan.note, request=request, draft=draft, kpis=figures,
            current=plan.current, saved_by=plan.saved_by))
    except StoreUnavailable:
        raise _unavailable("the plan was NOT saved")
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/current", response_model=OpenPlan)
def handle_current_plan() -> OpenPlan:
    """The current plan with today's figures; everything is null before the first plan."""
    try:
        return _open(plans.get_store().current())
    except StoreUnavailable:
        raise _unavailable("could not open the current plan")


@router.get("/{plan_id}", response_model=OpenPlan)
def handle_open_plan(plan_id: int) -> OpenPlan:
    try:
        return _open(plans.get_store().get(plan_id))
    except PlanNotFound:
        raise _not_found(plan_id)
    except StoreUnavailable:
        raise _unavailable("could not open the plan")


@router.post("/{plan_id}/current", response_model=SavedPlan)
def handle_make_current(plan_id: int) -> SavedPlan:
    try:
        return plans.get_store().make_current(plan_id)
    except PlanNotFound:
        raise _not_found(plan_id)
    except StoreUnavailable:
        raise _unavailable("the current plan was NOT changed")


@router.delete("/{plan_id}", status_code=204)
def handle_delete_plan(plan_id: int) -> Response:
    try:
        plans.get_store().delete(plan_id)
    except PlanNotFound:
        raise _not_found(plan_id)
    except CurrentPlan as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except StoreUnavailable:
        raise _unavailable("the plan was NOT deleted")
    return Response(status_code=204)
