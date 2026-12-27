"""Phase 2 optimization engine — OR-Tools CP-SAT.

`solve()` answers POST /api/v1/optimize by building and solving a
constraint model of the TSL plant from plant_config.yaml:

  - one main grade per day; changeover days may produce the outgoing and
    incoming group together within the pair's ceiling (free split)
  - grade sequence restricted to the 11 allowed transition pairs
  - min-run days per grade (the changeover day counts as day 1 of the new
    grade; the initial campaign is governed by `remain_days` and the
    final campaign may run past the horizon)
  - VCR campaigns: entered only via BR150 -> VCR-412, optional VCR-617
    tail, 412-only campaigns allowed, combined VCR days >= min_total_days
  - reactor lifecycle: RX1-2 max 60 production days then a 7-day clean,
    RX3-4 age <= 15 on the first VCR day, RX1-2 age < 50 at the last VCR
    day, cleanings never overlap and never run during VCR, age resets to
    0 after cleaning
  - calendar: grade switches only on weekdays, never on company holidays,
    and VCR campaigns may not end on a weekend/holiday

Objective: maximize fulfilled demand (capped per grade); the request's
objective only changes how strongly changeovers are penalized.

If ortools is not installed the endpoint falls back to the Phase 1
sample plan so the rest of the platform keeps working.
"""

import copy
import os
import time
from datetime import date, datetime, timedelta
from functools import lru_cache
from typing import List, NamedTuple

try:
    import yaml
except ImportError:  # pyyaml missing → the sample fallback keeps the API alive
    yaml = None

from optimization import allocation, changes, planning, product_split
from optimization.reactor import boundary_checks
from optimization.schemas import MAX_HORIZON_DAYS
from optimization.sample_plan import (
    ASSUMPTIONS,
    CHECKS,
    DAYS,
    DEMAND_DEFAULT,
    GRADES,
    GRADE_ORDER,
    PAIR_NOTES,
    PAIR_STATUS,
)

CONFIG_PATH = os.path.join(os.path.dirname(__file__), "plant_config.yaml")

GRADE_DISPLAY = {"VCR412": "VCR-412", "VCR617": "VCR-617"}
SLOT_ORDER = ["BR150", "BR150B", "BR360B", "VCR412", "VCR617", "BR150L", "BR150LGN"]
WD_NAMES = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]

# Changeover penalty weight per request objective — fulfilled tons dominate,
# the penalty only breaks ties between equally productive plans.
OBJ_CHANGEOVER_PENALTY = {
    "maximize_fulfilled": 2,
    "balance": 60,
    "minimize_changeover": 400,
}

# Part of the time limit in which a schedule to start from is worked out in full.
START_SHARE = 0.2


@lru_cache(maxsize=4)
def _read_config(path: str, changed: float) -> dict:
    with open(path, encoding="utf-8") as fh:
        return yaml.safe_load(fh)


def _load_config() -> dict:
    """The plant rules; the file is only read again after it has changed."""
    if yaml is None:
        raise ImportError("pyyaml is not installed")
    return copy.deepcopy(_read_config(CONFIG_PATH, os.path.getmtime(CONFIG_PATH)))


def _display(grade: str) -> str:
    return GRADE_DISPLAY.get(grade, grade)


def _next_monday(today: date) -> date:
    ahead = (0 - today.weekday()) % 7
    if ahead == 0:
        ahead = 7
    return today + timedelta(days=ahead)


def _fmt_day(d: date) -> str:
    return "%d %s" % (d.day, d.strftime("%b"))


# What the solver and the evaluator both say about the plant rules.
WORKING_DAYS = "Every grade change falls on a working day"
NO_VCR = "No VCR campaign in this plan"


def _count(n: int, noun: str) -> str:
    return "%d %s%s" % (n, noun, "" if n == 1 else "s")


def changes_text(labels: List[str]) -> str:
    return "%s, all allowed: %s" % (_count(len(labels), "grade change"), ", ".join(labels)) if labels else "No grade change in this plan"


def campaigns_text(campaigns) -> str:
    """(grade, days, shortest run) per campaign."""
    return "Campaign lengths, with the shortest run allowed: " + ", ".join(
        "%s %d d (%d)" % (_display(g), days, shortest) for g, days, shortest in campaigns)


def vcr_text(days: int, campaigns: int, shortest: int, rx34_ages: List[int], rx34_most: int, rx12_ages: List[int], rx12_most: int) -> str:
    text = "VCR runs %s in %s, at least %d each. RX3-4 starts it %s after its cleaning (at most %d)" % (
        _count(days, "day"), _count(campaigns, "campaign"), shortest, " and ".join(_count(a, "day") for a in rx34_ages) or "0 days", rx34_most)
    if rx12_ages:
        text += ", RX1-2 ends it at %s (at most %d)" % (" and ".join(_count(a, "day") for a in rx12_ages), rx12_most)
    return text


def cleanings_text(rx12: List[str], rx34: List[str]) -> str:
    return "Cleanings: RX1-2 %s; RX3-4 %s" % (" and ".join(rx12) or "none", " and ".join(rx34) or "none")


def ages_text(rx12: int, rx12_most: int, rx34: int) -> str:
    return "RX1-2 max age in plan: %d days (≤ %d); RX3-4: %d days" % (rx12, rx12_most, rx34)


def assumed_text(labels) -> str:
    return "The loss of 5 t is an assumption for these grade changes: %s" % ", ".join(sorted(labels))


def demand_check(fulfillment: List[dict]) -> dict:
    short = ["%s short %d t" % (r["disp"], r["shortage"]) for r in fulfillment if r["shortage"] > 0]
    if short:
        return {"level": "warn", "text": "Demand not fully met: " + ", ".join(short), "about": "demand"}
    return {"level": "ok", "text": "Demand fully met for all grades", "about": "demand"}


def _stop_note(stopped: dict, d: int) -> str:
    """Note of a day on which a what-if plant stop applies."""
    pairs = [pair for pair, flags in stopped.items() if flags[d]]
    return "Plant stopped" if len(pairs) == len(stopped) else "%s stopped" % pairs[0]


def _grades_payload(cfg: dict) -> list:
    order = [g for g in SLOT_ORDER if g in cfg["grades"]]
    order += [g for g in cfg["grades"] if g not in order]
    return [{"id": g, "disp": _display(g), "slot": i + 1} for i, g in enumerate(order)]


def plant_groups() -> list:
    """The product groups of plant_config.yaml in display order: [{id, disp, slot}].

    Read on every call, like the solver's rules, so a group added to the
    file is usable straight away.
    """
    return _grades_payload(_load_config())


def plant_rules() -> dict:
    """The figures of plant_config.yaml a planner needs while editing a plan by hand."""
    cfg = _load_config()
    return {
        "daily_tons": {g: int(v["daily_capacity_tons"]) for g, v in cfg["grades"].items()},
        "min_run_days": {g: int(v["min_run_days"]) for g, v in cfg["grades"].items()},
        "transitions": [[t["from"], t["to"]] for t in cfg["transitions"]],
        "vcr_grades": [cfg["vcr"]["entry_grade"], cfg["vcr"]["internal_switch"]["to"]],
        "vcr_min_days": int(cfg["vcr"]["min_total_days"]),
        "cleaning_days": int(cfg["reactor"]["cleaning_days"]),
        "max_age_days": int(cfg["reactor"]["rx12_max_age_days"]),
        "qc_days": int(cfg.get("planning", {}).get("qc_days", 5)),
        "butadiene_per_ton": float(cfg["butadiene"]["tons_per_ton"]),
    }


def _empty_payload(status: str, message: str, cfg: dict, solve_s: float, horizon: int, start_date: str) -> dict:
    grades = _grades_payload(cfg)
    return {
        "status": status,
        "mode": "cspat",
        "message": message,
        "solve_s": solve_s,
        "horizon_days": horizon,
        "start_date": start_date,
        "grades": grades,
        "demand_used": {},
        "kpis": {
            "status": status.replace("infeasible", "Infeasible").replace("unknown", "No solution"),
            "total_tons": 0,
            "fulfillment_pct": 0.0,
            "shortage_tons": 0,
            "changeover_days": 0,
            "solve_s": solve_s,
        },
        "fulfillment": [],
        "days": [],
        "pair_notes": {},
        "checks": [{"level": "warn", "text": message}],
        "assumptions": cfg.get("assumptions") or [],
    }


# ----------------------------------------------------------------------------
# sample fallback (Phase 1 behaviour) — used when ortools is unavailable
# ----------------------------------------------------------------------------
def _sample_response(req: dict, note: str) -> dict:
    started = time.perf_counter()
    requested = req.get("demand") or {}
    demand = {}
    for grade in GRADE_ORDER:
        value = requested.get(grade)
        demand[grade] = float(value) if value is not None else DEMAND_DEFAULT[grade]

    produced = {g: 0.0 for g in GRADE_ORDER}
    for day in DAYS:
        for grade, tons in zip(day["g"], day["t"]):
            produced[grade] += float(tons)
    fulfillment = []
    for grade in GRADE_ORDER:
        prod, dem = produced[grade], float(demand[grade])
        fulfillment.append({
            "grade": grade,
            "disp": GRADES[grade]["disp"],
            "slot": GRADES[grade]["slot"],
            "produced": round(prod, 1),
            "demand": round(dem, 1),
            "shortage": round(max(0.0, dem - prod), 1),
        })
    total_tons = round(sum(float(t) for day in DAYS for t in day["t"]), 1)
    total_demand = sum(r["demand"] for r in fulfillment)
    met = sum(min(r["produced"], r["demand"]) for r in fulfillment)
    shortage = sum(r["shortage"] for r in fulfillment)
    kpis = {
        "status": "Feasible (sample fallback)",
        "total_tons": total_tons,
        "fulfillment_pct": round(met / total_demand * 100.0, 1) if total_demand else 0.0,
        "shortage_tons": round(shortage, 1),
        "changeover_days": sum(1 for day in DAYS if day["chg"]),
        "solve_s": round(time.perf_counter() - started, 3),
    }
    days = [{
        "iso": day["iso"],
        "date": day["date"],
        "wd": day["wd"],
        "wknd": day["wknd"],
        "chg": day["chg"],
        "cap": day["cap"],
        "parts": [{"grade": g, "tons": t} for g, t in zip(day["g"], day["t"])],
        "p1": p1,
        "p2": p2,
        "reactors": [{
            "id": rid,
            "status": (p1, p2)[pi],
            "parts": ([{"grade": g, "tons": t} for g, t in zip(day["g"], day["t"])]
                      if (p1, p2)[pi] == "prod" else []),
        } for rid, pi in [("RX1", 0), ("RX2", 0), ("RX3", 1), ("RX4", 1)]],
        "rx": day["rx"],
        "note": day["note"],
    } for day, (p1, p2) in zip(DAYS, PAIR_STATUS)]
    return {
        "status": "feasible",
        "mode": "sample",
        "message": note,
        "solve_s": kpis["solve_s"],
        "horizon_days": len(DAYS),
        "start_date": DAYS[0]["iso"],
        "grades": [{"id": g, "disp": GRADES[g]["disp"], "slot": GRADES[g]["slot"]}
                   for g in GRADE_ORDER],
        "demand_used": {g: round(demand[g], 1) for g in GRADE_ORDER},
        "kpis": kpis,
        "fulfillment": fulfillment,
        "days": days,
        "pair_notes": PAIR_NOTES,
        "checks": CHECKS,
        "assumptions": ASSUMPTIONS,
    }


# ----------------------------------------------------------------------------
# CP-SAT model
# ----------------------------------------------------------------------------
class Reactors(NamedTuple):
    """Per pair (RX1-2, RX3-4), a list over the days."""

    run: tuple
    clean: tuple
    clean_start: tuple
    age: tuple          # production days since the last cleaning: at the start of each day, then at the end


def _add_reactor_rules(m, cfg: dict, vcr_main, vcr_start, vcr_end, first_ages, stopped) -> Reactors:
    """Which pair runs or cleans on each day, given the VCR days of the schedule."""
    rx12_max = int(cfg["reactor"]["rx12_max_age_days"])
    rx12_vcr_end_max = int(cfg["reactor"]["rx12_max_age_at_vcr_end"]) - 1  # strict "<"
    rx34_vcr_max = int(cfg["reactor"]["rx34_max_age_before_vcr"])
    clean_days = int(cfg["reactor"]["cleaning_days"])
    vcr_total_min = int(cfg["vcr"]["min_total_days"])
    H = len(vcr_main)
    Hr = range(H)

    run12 = [m.NewBoolVar(f"run12_{d}") for d in Hr]
    run34 = [m.NewBoolVar(f"run34_{d}") for d in Hr]
    cl12 = [m.NewBoolVar(f"cl12_{d}") for d in Hr]
    cl34 = [m.NewBoolVar(f"cl34_{d}") for d in Hr]
    for d in Hr:
        m.Add(run12[d] + cl12[d] <= 1)
        m.Add(run34[d] + cl34[d] <= 1)
        m.Add(cl12[d] + cl34[d] <= 1)
        if any(flags[d] for flags in stopped.values()):
            # A stopped pair cannot run. The other one takes over the BR grades
            # unless it is cleaning; VCR waits for all four reactors.
            for pair, runs, cleans in (("RX1-2", run12, cl12), ("RX3-4", run34, cl34)):
                m.Add(runs[d] + cleans[d] == 0).OnlyEnforceIf(vcr_main[d])
                if stopped[pair][d]:
                    m.Add(runs[d] == 0)
                else:
                    m.Add(runs[d] + cleans[d] == 1).OnlyEnforceIf(vcr_main[d].Not())
            continue
        # VCR needs all four reactors; BR days use exactly one pair
        m.Add(run12[d] == 1).OnlyEnforceIf(vcr_main[d])
        m.Add(run34[d] == 1).OnlyEnforceIf(vcr_main[d])
        m.Add(run12[d] + run34[d] == 1).OnlyEnforceIf(vcr_main[d].Not())
    # cleaning windows are exactly `clean_days` long and never overlap
    for d in range(H - 1):
        m.Add(cl34[d + 1] == 1).OnlyEnforceIf(vcr_end[d])
    starts_by_pair = []
    for cl, cl_name in ((cl12, "cl12"), (cl34, "cl34")):
        start_c = [m.NewBoolVar(f"{cl_name}_s_{d}") for d in Hr]
        starts_by_pair.append(start_c)
        for d in Hr:
            m.Add(cl[d] == sum(start_c[j] for j in range(max(0, d - clean_days + 1), d + 1)))
            for j in range(max(0, d - clean_days + 1), d):
                m.AddBoolOr([start_c[d].Not(), start_c[j].Not()])
    # ages = production days since last cleaning (reset to 0 by cleaning).
    # The lists run to H (not H-1) so the LAST day's production counts too:
    # an age that only reaches 60 in the morning would let the final day
    # push a pair past its limit, which the evaluator then rightly flagged.
    age12 = [m.NewIntVar(0, rx12_max, f"a12_{d}") for d in range(H + 1)]
    age34 = [m.NewIntVar(0, rx12_max, f"a34_{d}") for d in range(H + 1)]
    m.Add(age12[0] == first_ages[0])
    m.Add(age34[0] == first_ages[1])
    for ages, runs, starts in zip((age12, age34), (run12, run34), starts_by_pair):
        for d in Hr:
            advance = m.Add(ages[d + 1] == ages[d] + runs[d])
            if d + 1 >= clean_days:
                completed = starts[d + 1 - clean_days]
                advance.OnlyEnforceIf(completed.Not())
                m.Add(ages[d + 1] == 0).OnlyEnforceIf(completed)
    # gates: RX3-4 young enough on the first VCR day; RX1-2 young enough on the last
    for d in Hr:
        m.Add(age34[d] <= rx34_vcr_max).OnlyEnforceIf(vcr_start[d])
        # Age cannot decrease during VCR. Do not hide an impossible exit
        # by starting a short VCR block just before the horizon ends.
        m.Add(age12[d + 1] <= rx12_vcr_end_max).OnlyEnforceIf(vcr_main[d])
        if H - d < vcr_total_min:
            m.Add(age12[d] + vcr_total_min <= rx12_vcr_end_max).OnlyEnforceIf(vcr_start[d])
    return Reactors((run12, run34), (cl12, cl34), tuple(starts_by_pair), (age12, age34))


MOST_MOVED = 60             # days; further away counts the same


def _calmest_reactors(cfg: dict, vcr, vcr_start, vcr_end, first_ages, stopped, keep=None, limit_s: float = 5.0, must=()):
    """The reactor plan of a finished schedule with the fewest cleanings, then
    the fewest changes of the running pair; None when none is found in time.

    The main model only needs a reactor plan that is allowed, so it returns
    one with needless cleanings and pairs that take turns every day.
    `keep` (per pair, the first days of the cleanings planned so far) keeps
    them there, or as near as the rules allow. `must` are cleanings that start
    on their day whatever it takes: (index of the pair, first day).
    """
    from ortools.sat.python import cp_model

    m = cp_model.CpModel()
    H = len(vcr)

    def fixed(flags):
        out = [m.NewBoolVar("") for _ in flags]
        for var, flag in zip(out, flags):
            m.Add(var == int(flag))
        return out

    rx = _add_reactor_rules(m, cfg, fixed(vcr), fixed(vcr_start), fixed(vcr_end), first_ages, stopped)
    for pair, day in must:
        m.Add(rx.clean_start[pair][day] == 1)
    switches = []
    for d in range(1, H):
        if not vcr[d] and not vcr[d - 1]:
            for runs in rx.run:
                switch = m.NewBoolVar("")
                m.Add(switch >= runs[d] - runs[d - 1])
                switches.append(switch)
    # the plan goes on after its last day: one pair must last while the other is cleaned
    max_age, clean_days = int(cfg["reactor"]["rx12_max_age_days"]), int(cfg["reactor"]["cleaning_days"])
    worn_out = []
    for ages in rx.age:
        worn = m.NewBoolVar("")
        m.Add(ages[H] <= max_age - clean_days).OnlyEnforceIf(worn.Not())
        worn_out.append(worn)
    both_worn_out = m.NewBoolVar("")
    m.Add(both_worn_out >= sum(worn_out) - 1)
    # A cleaning rather moves a week and a half than that the pairs change once more.
    moved = sum(min([MOST_MOVED, *(abs(d - day) for day in days)]) * start
                for starts, days in zip(rx.clean_start, keep or ()) for d, start in enumerate(starts))
    cleanings = sum(sum(starts) for starts in rx.clean_start)
    m.Minimize(100_000 * both_worn_out + 1000 * cleanings + 10 * sum(switches) + moved)
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = limit_s
    solver.parameters.num_search_workers = 1            # deterministic; it takes milliseconds
    if solver.Solve(m) not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return None
    return Reactors(*(tuple([int(solver.Value(v)) for v in days] for days in pairs) for pairs in rx))


def grade_days(campaigns: List[dict], known, horizon: int) -> List[str]:
    """The grade of every day of a schedule. Raises ValueError when the campaigns do not fill the plan."""
    if not campaigns:
        raise ValueError("at least one campaign is required")
    out = []
    for campaign in campaigns:
        grade, days = campaign["grade"], int(campaign["days"])
        if grade not in known:
            raise ValueError("unknown grade %r" % grade)
        if days < 1:
            raise ValueError("every campaign needs at least one day")
        out.extend([grade] * days)
    if len(out) != horizon:
        raise ValueError("campaign days add up to %d but the horizon is %d days" % (len(out), horizon))
    return out


def _begin_with(m, is_main, schedule: List[int], workers: int, limit_s: float) -> None:
    """Make a known schedule the solver's first solution, so its answer is never worse than that schedule.

    A schedule names only the grade of each day. A short solve with those grades fixed adds the reactors and
    the split over the products. When the rules do not allow the schedule, it stays a hint.
    """
    from ortools.sat.python import cp_model

    for day, grade in zip(is_main, schedule):
        for g, var in enumerate(day):
            m.AddHint(var, int(g == grade))
    solver = cp_model.CpSolver()
    solver.parameters.fix_variables_to_their_hinted_value = True
    solver.parameters.max_time_in_seconds = limit_s
    solver.parameters.num_search_workers = workers
    if solver.Solve(m) not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return
    values = list(solver.ResponseProto().solution)
    m.ClearHints()
    m.Proto().solution_hint.vars.extend(range(len(values)))
    m.Proto().solution_hint.values.extend(values)


def _solve_cspat(cfg: dict, req: dict, started: float) -> dict:
    from ortools.sat.python import cp_model

    grades = list(cfg["grades"].keys())
    G = len(grades)
    gi = {g: i for i, g in enumerate(grades)}
    caps = [int(cfg["grades"][g]["daily_capacity_tons"]) for g in grades]
    min_runs = [int(cfg["grades"][g]["min_run_days"]) for g in grades]
    transitions = {(t["from"], t["to"]): int(t["ceiling_tons"]) for t in cfg["transitions"]}
    assumed_pairs = {(t["from"], t["to"]) for t in cfg["transitions"] if t.get("assumed")}
    vcr_total_min = int(cfg["vcr"]["min_total_days"])
    gi412 = gi[cfg["vcr"]["entry_grade"]]
    gi617 = gi[cfg["vcr"]["internal_switch"]["to"]]
    rx12_max = int(cfg["reactor"]["rx12_max_age_days"])
    rx12_vcr_end_max = int(cfg["reactor"]["rx12_max_age_at_vcr_end"]) - 1  # strict "<"
    rx34_vcr_max = int(cfg["reactor"]["rx34_max_age_before_vcr"])
    clean_days = int(cfg["reactor"]["cleaning_days"])
    weekdays_only = bool(cfg["calendar"].get("changeover_weekdays_only", True))
    holidays = set(cfg["calendar"].get("company_holidays") or [])
    holidays.update(h for h in (req.get("holidays") or []) if h)
    penalty = OBJ_CHANGEOVER_PENALTY.get(req.get("objective") or "maximize_fulfilled", 2)

    H = max(7, min(MAX_HORIZON_DAYS, int(req.get("horizon_days") or 28)))
    begin = grade_days(req["start_from"], gi, H) if req.get("start_from") else None

    requested = req.get("demand") or {}
    demand = {}
    for g in grades:
        value = requested.get(g)
        demand[g] = int(round(float(value))) if value is not None else int(DEMAND_DEFAULT.get(g, 0))

    start_iso = req.get("start_date") or ""
    try:
        start = datetime.strptime(start_iso, "%Y-%m-%d").date()
    except (ValueError, TypeError):
        start = _next_monday(date.today())
    dates = [start + timedelta(days=i) for i in range(H)]
    blocked_days = [d.weekday() >= 5 or d.isoformat() in holidays for d in dates]

    # Product-level planning: the requirement comes from stock, QC lots, open
    # orders and the monthly forecast (optimization/planning.py), not from
    # tons per grade. demand then holds each group's net requirement.
    plan_inputs = None
    what_if = changes.changes_of(req)
    stopped = changes.stopped_days(what_if, dates)
    down = [any(flags) for flags in zip(*stopped.values())]
    rubber_supply = None
    if req.get("use_planning_data"):
        qc_days = int((cfg.get("planning") or {}).get("qc_days", 5))
        plan_inputs = planning.load_inputs(grades, start, H, qc_days, req)
        demand = planning.group_requirements(plan_inputs, grades)
        rubber_supply = changes.rubber_supply(what_if, dates, float(cfg["butadiene"]["tons_per_ton"]))

    initial = req.get("initial") or {}
    g0 = gi.get(initial.get("grade") or grades[0], 0)
    remain = max(0, min(int(initial.get("remain_days") or 0), H))
    age12_0 = max(0, min(int(initial.get("rx12_age") or 0), rx12_max))
    age34_0 = max(0, min(int(initial.get("rx34_age") or 0), rx12_max))

    m = cp_model.CpModel()
    Hr = range(H)

    # ---- main grade per day -------------------------------------------------
    is_main = [[m.NewBoolVar(f"main_{d}_{g}") for g in range(G)] for d in Hr]
    for d in Hr:
        m.AddExactlyOne(is_main[d])
    main = [m.NewIntVar(0, G - 1, f"mainv_{d}") for d in Hr]
    for d in Hr:
        m.Add(main[d] == sum(g * is_main[d][g] for g in range(G)))

    # ---- changeover flags ---------------------------------------------------
    chg = [None] + [m.NewBoolVar(f"chg_{d}") for d in range(1, H)]
    for d in range(1, H):
        m.Add(main[d] != main[d - 1]).OnlyEnforceIf(chg[d])
        m.Add(main[d] == main[d - 1]).OnlyEnforceIf(chg[d].Not())

    # ---- production amounts -------------------------------------------------
    prod = [[m.NewIntVar(0, caps[g], f"prod_{d}_{g}") for g in range(G)] for d in Hr]
    for d in Hr:
        for g in range(G):
            if d == 0:
                m.Add(prod[0][g] <= caps[g] * is_main[0][g])
                continue
            w = m.NewBoolVar(f"was_{d}_{g}")  # outgoing group on a changeover day
            m.Add(w <= chg[d])
            m.Add(w <= is_main[d - 1][g])
            m.Add(w >= is_main[d - 1][g] + chg[d] - 1)
            a = m.NewBoolVar(f"act_{d}_{g}")  # group appears that day
            m.Add(a >= is_main[d][g])
            m.Add(a >= w)
            m.Add(a <= is_main[d][g] + w)
            m.Add(prod[d][g] <= caps[g] * a)

    # ---- transition table ---------------------------------------------------
    for d in range(1, H):
        for f in range(G):
            for t in range(G):
                if f != t and (grades[f], grades[t]) not in transitions:
                    m.AddBoolOr([is_main[d - 1][f].Not(), is_main[d][t].Not()])
    flat_ceil = [transitions.get((grades[f], grades[t]), 0) for f in range(G) for t in range(G)]
    for d in range(1, H):
        ceil_v = m.NewIntVar(0, 500, f"ceil_{d}")
        m.AddElement(main[d - 1] * G + main[d], flat_ceil, ceil_v)
        cap_v = m.NewIntVar(0, 500, f"cap_{d}")
        m.AddElement(main[d], caps, cap_v)
        total = sum(prod[d])
        m.Add(total <= ceil_v).OnlyEnforceIf(chg[d])
        m.Add(total <= cap_v).OnlyEnforceIf(chg[d].Not())
    # The main-grade sequence identifies the switch even when outgoing
    # production is zero. Keep the existing incoming-grade start rule, except
    # when the plant stands still (a stop, no butadiene): it restarts with
    # the new grade.
    for d in range(1, H):
        if down[d] or rubber_supply is not None:
            continue
        for (f, t) in transitions:
            lit = [chg[d], is_main[d - 1][gi[f]], is_main[d][gi[t]]]
            m.Add(prod[d][gi[t]] >= 1).OnlyEnforceIf(lit)
    if rubber_supply is not None:
        for d in Hr:
            m.Add(sum(sum(prod[t]) for t in range(d + 1)) <= sum(rubber_supply[: d + 1]))

    # ---- min run days -------------------------------------------------------
    for d in range(1, H):
        for g in range(G):
            s = m.NewBoolVar(f"mstart_{d}_{g}")
            m.Add(s <= is_main[d][g])
            m.Add(s <= chg[d])
            m.Add(s >= is_main[d][g] + chg[d] - 1)
            if d + min_runs[g] > H:
                # too close to the horizon end to prove the min-run: this
                # campaign must then run to the horizon end (no switch-out)
                for j in range(d, H):
                    m.Add(is_main[j][g] == 1).OnlyEnforceIf(s)
            else:
                for j in range(d, min(d + min_runs[g], H)):
                    m.Add(is_main[j][g] == 1).OnlyEnforceIf(s)

    # ---- initial state ------------------------------------------------------
    for d in range(min(remain, H)):
        m.Add(is_main[d][g0] == 1)

    # ---- VCR campaign rules -------------------------------------------------
    vcr_main = [m.NewBoolVar(f"vcr_{d}") for d in Hr]
    for d in Hr:
        m.Add(vcr_main[d] >= is_main[d][gi412])
        m.Add(vcr_main[d] >= is_main[d][gi617])
        m.Add(vcr_main[d] <= is_main[d][gi412] + is_main[d][gi617])

    vcr_start, vcr_end = [], []
    for d in Hr:
        sv = m.NewBoolVar(f"vcrs_{d}")
        if d == 0:
            m.Add(sv == vcr_main[0])
        else:
            m.Add(sv <= vcr_main[d])
            m.Add(sv <= vcr_main[d - 1].Not())
            m.Add(sv >= vcr_main[d] - vcr_main[d - 1])
        vcr_start.append(sv)
        ev = m.NewBoolVar(f"vcre_{d}")
        if d == H - 1:
            m.Add(ev == 0)  # No observed switch back to BR.
        else:
            m.Add(ev <= vcr_main[d])
            m.Add(ev <= vcr_main[d + 1].Not())
            m.Add(ev >= vcr_main[d] - vcr_main[d + 1])
        vcr_end.append(ev)
        # a VCR campaign may not end on a weekend/holiday (client rule)
        if blocked_days[d]:
            m.Add(ev == 0)
        need = min(vcr_total_min, H - d)
        m.Add(sum(vcr_main[j] for j in range(d, min(d + vcr_total_min, H))) >= need).OnlyEnforceIf(sv)

    # ---- calendar rule: switches on weekdays only ---------------------------
    if weekdays_only:
        for d in range(1, H):
            if blocked_days[d]:
                m.Add(chg[d] == 0)

    # ---- reactor lifecycle --------------------------------------------------
    rx = _add_reactor_rules(m, cfg, vcr_main, vcr_start, vcr_end, (age12_0, age34_0), stopped)
    run12, run34 = rx.run
    for d in Hr:
        if down[d]:
            m.Add(sum(prod[d]) <= max(caps) * (run12[d] + run34[d]))

    # ---- objective ----------------------------------------------------------
    changeovers = sum(chg[d] for d in range(1, H))
    plan_model = None
    if plan_inputs is not None:
        # orders on time >> minimum stock >> forecast >> changeovers >> output
        plan_model = planning.attach(m, plan_inputs, prod, grades, caps)
        m.Maximize(planning.W_OUTPUT * sum(prod[d][g] for d in Hr for g in range(G))
                   - planning.objective_terms(plan_model)
                   - planning.W_FORECAST * penalty * changeovers)
    else:
        demand_by_idx = [demand[g] for g in grades]
        fulfill = [m.NewIntVar(0, demand_by_idx[g], f"ful_{g}") for g in range(G)]
        for g in range(G):
            m.Add(fulfill[g] <= sum(prod[d][g] for d in Hr))
        m.Maximize(sum(fulfill) - penalty * changeovers)

    # ---- solve --------------------------------------------------------------
    limit_s = float(max(5, min(int(req.get("time_limit_s") or 30), 300)))
    # 8 parallel workers find good plans fast but are nondeterministic - the
    # returned plan varies with machine load (the flaky self-test failure).
    # Callers that need reproducible plans (the self-test) pass 1.
    workers = int(req.get("num_search_workers") or 8)
    began = time.perf_counter()
    if begin:
        _begin_with(m, is_main, [gi[g] for g in begin], workers, START_SHARE * limit_s)
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = max(1.0, limit_s - (time.perf_counter() - began))
    solver.parameters.num_search_workers = workers
    status = solver.Solve(m)
    solve_s = round(time.perf_counter() - started, 3)

    if status == cp_model.INFEASIBLE:
        return _empty_payload(
            "infeasible",
            "No plan satisfies every constraint for this input — try a shorter horizon, "
            "different initial state, or relax a rule in plant_config.yaml.",
            cfg, solve_s, H, dates[0].isoformat())
    if status != cp_model.OPTIMAL and status != cp_model.FEASIBLE:
        return _empty_payload(
            "unknown",
            "Solver hit the time limit without finding a plan — raise the time limit and run again.",
            cfg, solve_s, H, dates[0].isoformat())
    status_txt = "Optimal" if status == cp_model.OPTIMAL else "Feasible (time limit)"

    def val(v):
        return int(round(solver.Value(v)))

    mains = [grades[val(main[d])] for d in Hr]
    chg_flags = [False] + [val(chg[d]) == 1 for d in range(1, H)]
    vcr_v = [val(vcr_main[d]) == 1 for d in Hr]
    start_vcr_v = [val(vcr_start[d]) == 1 for d in Hr]
    end_vcr_v = [val(vcr_end[d]) == 1 for d in Hr]
    reactors = _calmest_reactors(cfg, vcr_v, start_vcr_v, end_vcr_v, (age12_0, age34_0), stopped) \
        or Reactors(*(tuple([val(v) for v in days] for days in pairs) for pairs in rx))
    run12_v, run34_v = ([bool(v) for v in days] for days in reactors.run)
    cl12_v, cl34_v = ([bool(v) for v in days] for days in reactors.clean)
    age12_v, age34_v = reactors.age         # day starts, then the true end age

    made = [{g: val(prod[d][gi[g]]) for g in grades} for d in Hr]
    plan_out = None
    if plan_inputs is not None:
        # The best split of the schedule found, exactly as the evaluator works
        # it out: a plan stopped at the time limit gets better, and opening it
        # for editing changes no figure.
        undisturbed = allocation.day_outputs(mains, [True] * H, dict(zip(grades, caps)), transitions)
        outputs = allocation.day_outputs(
            mains, [run12_v[d] or run34_v[d] for d in Hr], dict(zip(grades, caps)), transitions)
        group_tons, product_tons = allocation.allocate(plan_inputs, outputs, rubber_supply)
        made = [{g: day.get(g, 0) for g in grades} for day in group_tons]
        disruptions = changes.disruption_report(
            what_if, dates, float(cfg["butadiene"]["tons_per_ton"]), stopped, undisturbed, outputs,
            [sum(day.values()) for day in group_tons])
        plan_out = planning.report(planning.attach_free(plan_inputs, product_tons), dates)
    produced = {g: sum(day[g] for day in made) for g in grades}
    if plan_out is not None:
        shortage = planning.group_shortages(plan_inputs, grades, product_tons)
    else:
        shortage = {g: max(0, demand[g] - produced[g]) for g in grades}
    fulfillment = []
    for g in grades:
        fulfillment.append({
            "grade": g,
            "disp": _display(g),
            "slot": SLOT_ORDER.index(g) + 1 if g in SLOT_ORDER else G + 1,
            "produced": produced[g],
            "demand": demand[g],
            "shortage": shortage[g],
        })

    def campaign_windows(flags):
        windows, d = [], 0
        while d < H:
            if flags[d]:
                s = d
                while d < H and flags[d]:
                    d += 1
                windows.append("%s–%s" % (_fmt_day(dates[s]), _fmt_day(dates[d - 1])))
            else:
                d += 1
        return windows

    vcr_days = sum(vcr_v)
    n_campaigns = sum(start_vcr_v)
    chg_list = []
    assumed_used = set()
    days = []
    for d in Hr:
        dd = dates[d]
        cur = mains[d]
        chgd = chg_flags[d]
        notes = []
        if chgd:
            f = mains[d - 1]
            pair = (f, cur)
            cap = transitions[pair]
            parts = [{"grade": f, "tons": made[d][f]}, {"grade": cur, "tons": made[d][cur]}]
            parts = [p for p in parts if p["tons"] > 0] or [{"grade": cur, "tons": 0}]
            chg_list.append("%s→%s" % (_display(f), _display(cur)))
            if pair in assumed_pairs:
                assumed_used.add("%s→%s" % (_display(f), _display(cur)))
                notes.append("Changeover %s→%s · assumed −5 t loss" % (_display(f), _display(cur)))
            else:
                notes.append("Changeover %s→%s" % (_display(f), _display(cur)))
        else:
            parts = [{"grade": cur, "tons": made[d][cur]}]
            cap = None
        if down[d]:
            notes.append(_stop_note(stopped, d))
        if start_vcr_v[d]:
            notes.append("VCR campaign starts")
        if end_vcr_v[d]:
            notes.append("VCR campaign ends (%d VCR days)" % vcr_days)
        if cl12_v[d] and (d == 0 or not cl12_v[d - 1]):
            notes.append("RX1-2 cleaning starts (%d days)" % clean_days)
        if cl34_v[d] and (d == 0 or not cl34_v[d - 1]):
            notes.append("RX3-4 cleaning starts (%d days)" % clean_days)
        p1s = "prod" if run12_v[d] else "clean" if cl12_v[d] else "stop" if stopped["RX1-2"][d] else "idle"
        p2s = "prod" if run34_v[d] else "clean" if cl34_v[d] else "stop" if stopped["RX3-4"][d] else "idle"
        parts_prod = parts if p1s == "prod" or p2s == "prod" else []
        days.append({
            "iso": dd.isoformat(),
            "date": _fmt_day(dd),
            "wd": WD_NAMES[dd.weekday()],
            "wknd": dd.weekday() >= 5,
            "chg": chgd,
            "main_grade": cur,
            "cap": cap if chgd else None,
            "parts": parts,
            "p1": p1s,
            "p2": p2s,
            "reactors": [{
                "id": rid,
                "status": (p1s, p2s)[pi],
                "parts": parts_prod if (p1s, p2s)[pi] == "prod" else [],
            } for rid, pi in [("RX1", 0), ("RX2", 0), ("RX3", 1), ("RX4", 1)]],
            "rx": ("RX1-4" if run12_v[d] and run34_v[d] else "RX1-2" if run12_v[d]
                   else "RX3-4" if run34_v[d] else "—"),
            "note": " · ".join(notes),
        })
        if plan_out is not None:
            days[-1]["products"] = [{"material_no": mat, "tons": tons}
                                    for mat, tons in sorted(plan_out["alloc_by_day"][d].items())]

    def pair_note(cl_flags, age_vals):
        windows = campaign_windows(cl_flags)
        base = "Cleaning: " + " and ".join(windows) if windows else "No cleaning in this horizon"
        return "%s · age at plan end: %d days" % (base, age_vals[-1])

    pair_notes = {
        "RX1-2": pair_note(cl12_v, age12_v),
        "RX3-4": pair_note(cl34_v, age34_v),
    }

    # ---- constraint check report -------------------------------------------
    checks = boundary_checks(vcr_v, {"RX1-2": cl12_v, "RX3-4": cl34_v}, vcr_total_min, clean_days)
    checks.append({
        "level": "ok",
        "text": changes_text(chg_list),
    })
    campaigns = []
    d0 = 0
    for d in range(1, H + 1):
        if d == H or mains[d] != mains[d - 1]:
            campaigns.append((mains[d0], d - d0))
            d0 = d
    checks.append({
        "level": "ok",
        "text": campaigns_text((g, length, min_runs[gi[g]]) for g, length in campaigns),
    })
    if vcr_days:
        s_ages = [age34_v[d] for d in Hr if start_vcr_v[d]]
        e_ages = [age12_v[d + 1] for d in Hr if end_vcr_v[d]]
        checks.append({"level": "ok", "text": vcr_text(vcr_days, n_campaigns, vcr_total_min, s_ages, rx34_vcr_max, e_ages, rx12_vcr_end_max)})
    else:
        checks.append({"level": "ok", "text": NO_VCR})
    checks.append({"level": "ok", "text": cleanings_text(campaign_windows(cl12_v), campaign_windows(cl34_v))})
    checks.append({"level": "ok", "text": ages_text(max(age12_v), rx12_max, max(age34_v))})
    if any(chg_flags):
        checks.append({"level": "ok", "text": WORKING_DAYS})
    if assumed_used:
        checks.append({"level": "warn", "text": assumed_text(assumed_used)})
    if plan_out is not None:
        planned_groups = {product.group for product in plan_inputs.products}
        plan_out["planning"]["unallocated_tons"] = {
            g: produced[g] for g in grades if g not in planned_groups and produced[g] > 0}
        checks.extend(planning.checks(plan_out["planning"]))
        checks.extend(changes.checks(disruptions))
    checks.append(demand_check(fulfillment))

    total_tons = sum(produced.values())
    total_demand = sum(demand.values())
    met = sum(demand[g] - min(shortage[g], demand[g]) for g in grades)
    kpis = {
        "status": status_txt,
        "total_tons": total_tons,
        "fulfillment_pct": round(met / total_demand * 100.0, 1) if total_demand else 0.0,
        "shortage_tons": sum(r["shortage"] for r in fulfillment),
        "changeover_days": sum(chg_flags),
        "solve_s": solve_s,
    }

    result = {
        "status": "feasible",
        "mode": "cspat",
        "solve_s": solve_s,
        "horizon_days": H,
        "start_date": dates[0].isoformat(),
        "grades": _grades_payload(cfg),
        "demand_used": {g: demand[g] for g in grades},
        "kpis": kpis,
        "fulfillment": fulfillment,
        "days": days,
        "pair_notes": pair_notes,
        "checks": checks,
        "assumptions": cfg.get("assumptions") or [],
    }
    if plan_out is not None:
        result["planning"] = plan_out["planning"]
        result["disruptions"] = disruptions
    return result


def solve(req: dict) -> dict:
    """Entry point used by main.py — response contract identical to Phase 1.

    product_demand (tons per product) is summed into each group's demand
    before solving and the output is shared over the products afterwards
    (optimization/product_split.py). Raises ProductDemandError for a
    product the plan cannot use.
    """
    started = time.perf_counter()
    cfg = _load_config()
    demand_split = product_split.load_and_prepare(req)
    try:
        result = _solve_cspat(cfg, req, started)
    except ImportError:
        result = _sample_response(
            req,
            "ortools is not installed — serving the Phase 1 sample plan instead. "
            "Install with: pip install ortools pyyaml",
        )
    if demand_split is not None:
        product_split.apply(result, demand_split)
    return result
