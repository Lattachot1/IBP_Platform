"""Manual-plan evaluation — the rule checker behind the editable Gantt.

POST /api/v1/optimize/evaluate takes a campaign sequence (grade + days,
filling the horizon), cleaning windows per reactor pair, the reactor-pair
plan and the same scope inputs as /api/v1/optimize. It expands that to a
day-by-day plan and checks it against every rule in plant_config.yaml —
the same rules the CP-SAT model enforces, with the same semantics:

  - transitions limited to the Allow_GradeChange pairs, changeover-day
    output capped by the pair ceiling (split by remaining demand)
  - min-run days per campaign (final campaign waived at the horizon end),
    initial campaign governed by `initial.remain_days`
  - VCR campaigns: combined length >= min_total_days (waived when the
    campaign runs to the horizon end), never ending on a weekend/holiday,
    all four reactors running
  - reactor lifecycle: cleaning windows of exactly `cleaning_days`, one
    pair at a time, pair age <= rx12_max_age_days, RX3-4 age <= 15 on the
    first VCR day, RX1-2 age < 50 after the last VCR day's production;
    RX3-4 starts cleaning on the first BR day after VCR
  - calendar: grade switches only on weekdays, never on company holidays

The response has the same shape as the solver's so the /optimize page
renders it with the same Gantt; `checks` carries level "conflict" for
broken rules plus the day indexes involved so the page can highlight
them. Rules and figures live in plant_config.yaml only.

With `arrange_reactors` the cleanings and the running pair follow the
campaigns, so a planner only has to move those.
"""

from datetime import date, datetime, timedelta
from typing import Optional

from optimization import changes
from optimization.changes import PAIRS
from optimization.engine import (
    NO_VCR,
    SLOT_ORDER,
    WD_NAMES,
    WORKING_DAYS,
    _calmest_reactors,
    _display,
    _fmt_day,
    _grades_payload,
    _load_config,
    _next_monday,
    _stop_note,
    ages_text,
    assumed_text,
    campaigns_text,
    changes_text,
    cleanings_text,
    demand_check,
    grade_days,
    vcr_text,
)
from optimization.sample_plan import DEMAND_DEFAULT
from optimization.reactor import boundary_checks
from optimization.schemas import MAX_HORIZON_DAYS


def _other(pair: str) -> str:
    return PAIRS[1] if pair == PAIRS[0] else PAIRS[0]


def _windows(flags, dates):
    out, d = [], 0
    while d < len(flags):
        if flags[d]:
            s = d
            while d < len(flags) and flags[d]:
                d += 1
            out.append((s, d - 1))
        else:
            d += 1
    return out


def _fmt_window(w, dates):
    return "%s–%s" % (_fmt_day(dates[w[0]]), _fmt_day(dates[w[1]]))


def _days(n) -> str:
    return "%d day%s" % (n, "" if n == 1 else "s")


def _more_days(n) -> str:
    return "%d more day%s" % (n, "" if n == 1 else "s")


def draft_from_result(res: dict) -> dict:
    """Derive the editable draft (campaigns / cleanings / pair plan) from a
    solver or evaluator response. Mirrors draftFromResult() on the page;
    used by the self-test to prove the evaluator accepts every solver plan.
    """
    days = res.get("days") or []
    mains = []
    for i, d in enumerate(days):
        if d.get("main_grade"):
            mains.append(d["main_grade"])
            continue
        if not d["parts"]:
            mains.append(mains[-1] if mains else "")
            continue
        mains.append(d["parts"][-1]["grade"] if d["chg"] and len(d["parts"]) > 1 else d["parts"][0]["grade"])
    campaigns = []
    for g in mains:
        if campaigns and campaigns[-1]["grade"] == g:
            campaigns[-1]["days"] += 1
        else:
            campaigns.append({"grade": g, "days": 1})
    # Back-to-back cleaning windows show up as one long run of "clean" days;
    # split every run into windows of cleaning_days (the last one may be cut
    # off by the horizon end).
    try:
        clean_days = int(_load_config()["reactor"]["cleaning_days"])
    except Exception:
        clean_days = 7
    cleanings = []
    for key, pair in (("p1", "RX1-2"), ("p2", "RX3-4")):
        flags = [d.get(key) == "clean" for d in days]
        for s, e in _windows(flags, None):
            for start in range(s, e + 1, clean_days):
                cleanings.append({"pair": pair, "start": start})
    starts, acc = [], 0
    for c in campaigns:
        starts.append(acc)
        acc += c["days"]

    def locate(day):
        for k in range(len(campaigns) - 1, -1, -1):
            if day >= starts[k]:
                return k, min(day - starts[k], campaigns[k]["days"] - 1)
        return 0, 0

    pair_plan = []
    cur = None
    for i, d in enumerate(days):
        p1, p2 = d.get("p1"), d.get("p2")
        if p1 == "prod" and p2 == "prod":
            continue  # VCR day — both pairs by rule, nothing to record
        pair = "RX1-2" if p1 == "prod" else ("RX3-4" if p2 == "prod" else None)
        if pair and pair != cur:
            k, off = locate(i)
            pair_plan.append({"campaign": k, "offset": off, "pair": pair})
            cur = pair
    return {"campaigns": campaigns, "cleanings": cleanings, "pair_plan": pair_plan}


def evaluate(req: dict) -> dict:
    """Entry point used by main.py. Raises ValueError on a malformed draft
    (ProductDemandError, a ValueError too, for an unusable product_demand)."""
    from optimization import product_split

    demand_split = product_split.load_and_prepare(req)
    result = _evaluate(_load_config(), req)
    if demand_split is not None:
        product_split.apply(result, demand_split)
    return result


ARRANGE_LIMIT_S = 1.0       # two months take under 0.1 s; a longer plan gets the best one found


def _arranged_reactors(cfg: dict, campaigns: list, vcr: list, first_ages: tuple, stopped: dict, cleanings: list, seen: dict):
    """Cleanings and running pairs that keep every reactor rule for these
    campaigns, moving the given cleanings only where they have to; None when
    the campaigns leave no such plan."""
    H = len(vcr)
    # they only depend on the VCR days: schedules that share those share the reactors
    if tuple(vcr) not in seen:
        starts = [on and (d == 0 or not vcr[d - 1]) for d, on in enumerate(vcr)]
        ends = [on and (d == H - 1 or not vcr[d + 1]) for d, on in enumerate(vcr)]
        keep = tuple({int(c["start"]) for c in cleanings if c["pair"] == pair} for pair in PAIRS)
        must = [(PAIRS.index(c["pair"]), int(c["start"])) for c in cleanings if c.get("must")]
        try:
            seen[tuple(vcr)] = _calmest_reactors(cfg, vcr, starts, ends, first_ages, stopped, keep, ARRANGE_LIMIT_S, must)
        except ImportError:             # no solver on this machine
            return None
    rx = seen[tuple(vcr)]
    if rx is None:
        return None
    pair_plan, running, day = [], None, 0
    for k, (_, days) in enumerate(campaigns):
        for offset in range(days):
            pair = next((p for p, runs in zip(PAIRS, rx.run) if runs[day]), None) if not vcr[day] else None
            if pair and pair != running:
                pair_plan.append({"campaign": k, "offset": offset, "pair": pair})
                running = pair
            day += 1
    return {"pair_plan": pair_plan,
            "cleanings": [{"pair": p, "start": d} for p, days in zip(PAIRS, rx.clean_start) for d, on in enumerate(days) if on]}


def _attach_planning(result: dict, inputs, product_tons: dict) -> None:
    """Add the planning section (stock, orders, forecast per product) to the
    evaluation of a plan built from the planning data."""
    from optimization import planning

    days = result["days"]
    section = planning.report(planning.attach_free(inputs, product_tons),
                              [date.fromisoformat(day["iso"]) for day in days])
    result["planning"] = section["planning"]
    planned_groups = {product.group for product in inputs.products}
    result["planning"]["unallocated_tons"] = {
        row["grade"]: row["produced"] for row in result["fulfillment"]
        if row["grade"] not in planned_groups and row["produced"] > 0}
    result["checks"].extend(planning.checks(result["planning"]))
    for d, alloc in enumerate(section["alloc_by_day"]):
        if alloc:
            days[d]["products"] = [{"material_no": m, "tons": t} for m, t in sorted(alloc.items())]


def plan_days(cfg: dict, req: dict) -> tuple:
    """The dates of the plan, and for each whether it is a weekend or a holiday."""
    holidays = {*(cfg["calendar"].get("company_holidays") or []), *(req.get("holidays") or [])}
    try:
        start = datetime.strptime(req.get("start_date") or "", "%Y-%m-%d").date()
    except (ValueError, TypeError):
        start = _next_monday(date.today())
    horizon = max(7, min(MAX_HORIZON_DAYS, int(req.get("horizon_days") or 28)))
    dates = [start + timedelta(days=i) for i in range(horizon)]
    return dates, [d.weekday() >= 5 or d.isoformat() in holidays for d in dates]


def planning_inputs(cfg: dict, req: dict):
    """Stock, orders and forecast for the plan of a request, as they are now."""
    from optimization import planning

    dates, _ = plan_days(cfg, req)
    return planning.load_inputs(list(cfg["grades"].keys()), dates[0], len(dates), int(cfg.get("planning", {}).get("qc_days", 5)), req)


def _evaluate(cfg: dict, req: dict, seen: Optional[dict] = None) -> dict:
    """The plan of a request, judged. A caller that judges many schedules of the
    same request passes one `seen`: it keeps what they have in common."""
    seen = {} if seen is None else seen
    grades = list(cfg["grades"].keys())
    caps = {g: int(cfg["grades"][g]["daily_capacity_tons"]) for g in grades}
    min_runs = {g: int(cfg["grades"][g]["min_run_days"]) for g in grades}
    transitions = {(t["from"], t["to"]): int(t["ceiling_tons"]) for t in cfg["transitions"]}
    assumed_pairs = {(t["from"], t["to"]) for t in cfg["transitions"] if t.get("assumed")}
    vcr_grades = {cfg["vcr"]["entry_grade"], cfg["vcr"]["internal_switch"]["to"]}
    vcr_total_min = int(cfg["vcr"]["min_total_days"])
    rx_max_age = int(cfg["reactor"]["rx12_max_age_days"])
    rx12_vcr_end = int(cfg["reactor"]["rx12_max_age_at_vcr_end"])     # strict "<"
    rx34_vcr_max = int(cfg["reactor"]["rx34_max_age_before_vcr"])
    clean_days = int(cfg["reactor"]["cleaning_days"])
    weekdays_only = bool(cfg["calendar"].get("changeover_weekdays_only", True))
    dates, blocked = plan_days(cfg, req)
    start, H = dates[0], len(dates)

    requested = req.get("demand") or {}
    demand = {}
    for g in grades:
        value = requested.get(g)
        demand[g] = int(round(float(value))) if value is not None else int(DEMAND_DEFAULT.get(g, 0))

    plan_inputs = None
    what_if = changes.changes_of(req)
    stopped = changes.stopped_days(what_if, dates)
    down = [any(flags) for flags in zip(*stopped.values())]
    if req.get("use_planning_data"):
        from optimization import planning
        if "inputs" not in seen:
            seen["inputs"] = planning_inputs(cfg, req)
        plan_inputs = seen["inputs"]
        demand = planning.group_requirements(plan_inputs, grades)

    initial = req.get("initial") or {}
    g0 = initial.get("grade") or grades[0]
    remain = max(0, min(int(initial.get("remain_days") or 0), H))
    age0 = {
        "RX1-2": max(0, int(initial.get("rx12_age") or 0)),
        "RX3-4": max(0, int(initial.get("rx34_age") or 0)),
    }

    # ---- expand the draft ---------------------------------------------------
    mains = grade_days(req.get("campaigns"), caps, H)
    campaigns = [(c["grade"], int(c["days"])) for c in req["campaigns"]]
    chg = [False] + [mains[d] != mains[d - 1] for d in range(1, H)]
    vcr = [g in vcr_grades for g in mains]

    conflicts = []   # {"text", "days"}
    warns = []
    oks = []

    def conflict(text, days=()):
        conflicts.append({"level": "conflict", "text": text, "days": sorted(set(int(d) for d in days))})

    if req.get("arrange_reactors"):
        req = {**req, **(_arranged_reactors(
            cfg, campaigns, vcr, tuple(min(age0[p], rx_max_age) for p in PAIRS), stopped, req.get("cleanings") or [], seen) or {})}

    # ---- cleaning windows ---------------------------------------------------
    cl = {p: [False] * H for p in PAIRS}
    completions = {p: set() for p in PAIRS}
    for c in req.get("cleanings") or []:
        pair = c["pair"]
        if pair not in cl:
            raise ValueError("unknown reactor pair %r" % pair)
        s = max(0, min(H - 1, int(c["start"])))
        completions[pair].add(s + clean_days - 1)
        overlap = [j for j in range(s, min(H, s + clean_days)) if cl[pair][j]]
        if overlap:
            conflict("%s has two cleanings that overlap on %s" % (pair, _fmt_day(dates[overlap[0]])), overlap)
        for j in range(s, min(H, s + clean_days)):
            cl[pair][j] = True
    both_clean = [d for d in range(H) if cl["RX1-2"][d] and cl["RX3-4"][d]]
    if both_clean:
        conflict("Both reactor pairs are being cleaned on %s; only one can be cleaned at a time"
                 % _fmt_day(dates[both_clean[0]]), both_clean)

    # ---- which pair produces on BR days: follows the pair plan (anchored
    #      to campaigns), hands over to the other pair while cleaning or
    #      when it would exceed its age limit ------------------------------
    camp_starts, acc = [], 0
    for _g, n in campaigns:
        camp_starts.append(acc)
        acc += n
    segs = []
    for s in req.get("pair_plan") or []:
        k = int(s.get("campaign", 0))
        if 0 <= k < len(campaigns):
            off = max(0, min(int(s.get("offset", 0)), campaigns[k][1] - 1))
            segs.append((camp_starts[k] + off, s["pair"]))
    segs.sort()
    plan_pair, cur, i = [], "RX1-2", 0
    for d in range(H):
        while i < len(segs) and segs[i][0] <= d:
            cur = segs[i][1]
            i += 1
        plan_pair.append(cur)

    # ages = production days since the last cleaning, counted before the
    # day's production exactly like the solver's age variables
    age = {p: [0] * (H + 1) for p in PAIRS}
    for p in PAIRS:
        age[p][0] = min(age0[p], rx_max_age)
    run = {p: [False] * H for p in PAIRS}
    vcr_clean_days = []
    handovers = {p: [] for p in PAIRS}
    for d in range(H):
        if vcr[d]:
            for p in PAIRS:
                if cl[p][d]:
                    vcr_clean_days.append((p, d))
                elif not down[d]:       # VCR needs all four reactors: one stopped pair stops both
                    run[p][d] = True
        else:
            p = plan_pair[d]
            o = _other(p)
            other_can_run = not cl[o][d] and not stopped[o][d]
            if cl[p][d] or stopped[p][d]:
                if other_can_run:
                    run[o][d] = True
            elif age[p][d] + 1 > rx_max_age and other_can_run and age[o][d] + 1 <= rx_max_age:
                # the planned pair is due for cleaning — let the other pair
                # carry the BR grade instead of breaking the age rule
                run[o][d] = True
                handovers[p].append(d)
            else:
                run[p][d] = True
        for p in PAIRS:
            if d in completions[p]:
                age[p][d + 1] = 0
            else:
                age[p][d + 1] = age[p][d] + (1 if run[p][d] else 0)
    if vcr_clean_days:
        by_pair = {}
        for p, d in vcr_clean_days:
            by_pair.setdefault(p, []).append(d)
        for p, ds in by_pair.items():
            conflict("%s is being cleaned during the VCR campaign (%s); VCR needs all four reactors"
                     % (p, _fmt_day(dates[ds[0]])), ds)
    for p in PAIRS:
        over = [d for d in range(H) if age[p][d + 1] > rx_max_age]
        if over:
            conflict("%s passes %d production days without a cleaning on %s"
                     % (p, rx_max_age, _fmt_day(dates[over[0]])), over)
        if handovers[p]:
            warns.append({"level": "warn", "days": handovers[p],
                          "text": "%s reaches its limit of %d production days on %s, so %s takes over; plan a cleaning of %s"
                          % (p, rx_max_age, _fmt_day(dates[handovers[p][0]]), _other(p), p)})

    # ---- campaigns: min-run and initial state --------------------------------
    camps = []
    s = 0
    for d in range(1, H + 1):
        if d == H or mains[d] != mains[d - 1]:
            camps.append((mains[s], s, d - 1))
            s = d
    first_g, first_a, first_b = camps[0]
    if remain > 0 and (first_g != g0 or (first_b - first_a + 1) < remain):
        conflict("The plan must start with %s for %s: that campaign has not reached its shortest run"
                 % (_display(g0), _more_days(remain)), range(0, min(remain, H)))
    short_runs = []
    for g, a, b in camps[1:]:
        length = b - a + 1
        if b < H - 1 and length < min_runs[g]:
            short_runs.append((g, a, b, length))
    for g, a, b, length in short_runs:
        conflict("%s runs only %s from %s; its shortest run is %s"
                 % (_display(g), _days(length), _fmt_day(dates[a]), _days(min_runs[g])), range(a, b + 1))

    # ---- transitions and calendar ------------------------------------------
    chg_list = []
    assumed_used = set()
    off_day_changes = False
    for d in range(1, H):
        if not chg[d]:
            continue
        pair = (mains[d - 1], mains[d])
        label = "%s→%s" % (_display(pair[0]), _display(pair[1]))
        chg_list.append(label)
        if pair not in transitions:
            conflict("%s on %s is not an allowed grade change" % (label, _fmt_day(dates[d])), [d])
        elif pair in assumed_pairs:
            assumed_used.add(label)
        if weekdays_only and blocked[d]:
            off_day_changes = True
            conflict("%s falls on a weekend or holiday (%s)" % (label, _fmt_day(dates[d])), [d])

    # ---- VCR campaign structure --------------------------------------------
    vcr_blocks = _windows(vcr, dates)
    vcr_days = sum(vcr)
    before_vcr = len(conflicts)
    for a, b in vcr_blocks:
        length = b - a + 1
        if length < vcr_total_min:
            if b < H - 1:
                conflict("The VCR campaign from %s runs only %s; VCR-412 and VCR-617 need at least %s together"
                         % (_fmt_day(dates[a]), _days(length), _days(vcr_total_min)), range(a, b + 1))
        if b < H - 1 and not cl["RX3-4"][b + 1]:
            conflict("RX3-4 must start cleaning on %s, the first BR day after VCR" % _fmt_day(dates[b + 1]), [b + 1])
        if b < H - 1 and blocked[b]:
            conflict("The VCR campaign ends on a weekend or holiday (%s); the change back to BR150 needs a working day"
                     % _fmt_day(dates[b]), [b])
        if age["RX3-4"][a] > rx34_vcr_max:
            conflict("RX3-4 has run %s since its cleaning when VCR starts (%s); the most allowed is %d, so clean it earlier"
                     % (_days(age["RX3-4"][a]), _fmt_day(dates[a]), rx34_vcr_max), [a])
        owed = max(0, vcr_total_min - length) if b == H - 1 else 0
        if age["RX1-2"][b + 1] + owed >= rx12_vcr_end:
            beyond = ", with %s of VCR still to come after the plan" % _days(owed) if owed else ""
            conflict("RX1-2 age after VCR production is %d days on %s%s; it must stay under %d"
                     % (age["RX1-2"][b + 1], _fmt_day(dates[b]), beyond, rx12_vcr_end), [b])
    vcr_broken = len(conflicts) > before_vcr
    warns.extend(boundary_checks(vcr, cl, vcr_total_min, clean_days))

    # ---- production and fulfillment ----------------------------------------
    # Normal days run at full capacity. Changeover days split the pair
    # ceiling with no outgoing floor: with the planning data the split serves
    # the orders best (optimization/allocation.py), otherwise it prefers the
    # grade with the larger shortage (computed after all normal-day output,
    # then day by day in order).
    available = [
        (run["RX1-2"][d] and run["RX3-4"][d]) if vcr[d] else (run["RX1-2"][d] or run["RX3-4"][d])
        for d in range(H)
    ]
    produced = {g: 0 for g in grades}
    shortage = None
    day_parts = [None] * H
    if plan_inputs is not None:
        from optimization import allocation, planning
        per_ton = float(cfg["butadiene"]["tons_per_ton"])
        outputs = allocation.day_outputs(mains, available, caps, transitions)
        supply, reachable = changes.rubber_supply(what_if, dates, per_ton), outputs
        if supply is not None and what_if.butadiene.run_until_empty:
            reachable, supply = allocation.cut_to_supply(outputs, supply), None
        group_tons, product_tons = allocation.allocate(plan_inputs, reachable, supply)
        disruptions = changes.disruption_report(
            what_if, dates, per_ton, stopped, allocation.day_outputs(mains, [True] * H, caps, transitions),
            outputs, [sum(tons.values()) for tons in group_tons])
        for d, tons in enumerate(group_tons):
            day_parts[d] = [{"grade": g, "tons": t} for g, t in tons.items()]
            for g, t in tons.items():
                produced[g] += t
        shortage = planning.group_shortages(plan_inputs, grades, product_tons)
    for d in range(H if plan_inputs is None else 0):
        if not chg[d]:
            tons = caps[mains[d]] if available[d] else 0
            day_parts[d] = [{"grade": mains[d], "tons": tons}]
            produced[mains[d]] += tons
    for d in range(1, H if plan_inputs is None else 0):
        if not chg[d]:
            continue
        f, t = mains[d - 1], mains[d]
        ceiling = transitions.get((f, t), caps[t])
        if not available[d]:
            out, inc = 0, 0
        else:
            short_f = max(0, demand[f] - produced[f])
            short_t = max(0, demand[t] - produced[t])
            preferred = short_f if short_f >= short_t else min(short_f, max(0, ceiling - short_t))
            out = max(0, ceiling - caps[t], min(preferred, caps[f], ceiling - 1))
            inc = ceiling - out
        day_parts[d] = [{"grade": f, "tons": out}, {"grade": t, "tons": inc}]
        produced[f] += out
        produced[t] += inc

    days = []
    conflict_days = {}
    for c in conflicts:
        for d in c["days"]:
            conflict_days.setdefault(d, []).append(c["text"])
    for d in range(H):
        dd = dates[d]
        cur_g = mains[d]
        notes = []
        parts = day_parts[d]
        if chg[d]:
            f = mains[d - 1]
            cap = transitions.get((f, cur_g), caps[cur_g])
            notes.append("Changeover %s→%s" % (_display(f), _display(cur_g)))
            if available[d]:
                parts = [p for p in parts if p["tons"] > 0] or [{"grade": cur_g, "tons": 0}]
        else:
            cap = None
        if down[d]:
            notes.append(_stop_note(stopped, d))
        elif not available[d]:
            notes.append("No reactor pair available — no output credited")
        if vcr[d] and (d == 0 or not vcr[d - 1]):
            notes.append("VCR campaign starts")
        if vcr[d] and d < H - 1 and not vcr[d + 1]:
            notes.append("VCR campaign ends")
        for p, key in (("RX1-2", "RX1-2"), ("RX3-4", "RX3-4")):
            if cl[p][d] and (d == 0 or not cl[p][d - 1]):
                notes.append("%s cleaning starts (%d days)" % (key, clean_days))
        p1s, p2s = ("prod" if run[p][d] else "clean" if cl[p][d] else "stop" if stopped[p][d] else "idle" for p in PAIRS)
        parts_prod = parts if available[d] else []
        if d in conflict_days:
            notes.append("⚠ " + " · ".join(conflict_days[d]))
        days.append({
            "iso": dd.isoformat(),
            "date": _fmt_day(dd),
            "wd": WD_NAMES[dd.weekday()],
            "wknd": dd.weekday() >= 5,
            "chg": chg[d],
            "main_grade": cur_g,
            "cap": cap if chg[d] else None,
            "parts": parts,
            "p1": p1s,
            "p2": p2s,
            "reactors": [{
                "id": rid,
                "status": (p1s, p2s)[pi],
                "parts": parts_prod if (p1s, p2s)[pi] == "prod" else [],
            } for rid, pi in [("RX1", 0), ("RX2", 0), ("RX3", 1), ("RX4", 1)]],
            "rx": ("RX1-4" if run["RX1-2"][d] and run["RX3-4"][d] else "RX1-2" if run["RX1-2"][d]
                   else "RX3-4" if run["RX3-4"][d] else "—"),
            "note": " · ".join(notes),
            "conflict": d in conflict_days,
        })

    fulfillment = []
    for g in grades:
        fulfillment.append({
            "grade": g,
            "disp": _display(g),
            "slot": SLOT_ORDER.index(g) + 1 if g in SLOT_ORDER else len(grades) + 1,
            "produced": produced[g],
            "demand": demand[g],
            "shortage": shortage[g] if shortage is not None else max(0, demand[g] - produced[g]),
        })

    # ---- report ---------------------------------------------------------------
    if chg_list:
        if all((mains[d - 1], mains[d]) in transitions for d in range(1, H) if chg[d]):
            oks.append({"level": "ok", "text": changes_text(chg_list)})
    else:
        oks.append({"level": "ok", "text": changes_text([])})
    # a rule that is broken is already named above
    if not short_runs:
        oks.append({"level": "ok", "text": campaigns_text((g, b - a + 1, min_runs[g]) for g, a, b in camps)})
    if not vcr_days:
        oks.append({"level": "ok", "text": NO_VCR})
    elif not vcr_broken:
        oks.append({"level": "ok", "text": vcr_text(
            vcr_days, len(vcr_blocks), vcr_total_min, [age["RX3-4"][a] for a, _ in vcr_blocks], rx34_vcr_max,
            [age["RX1-2"][b + 1] for _, b in vcr_blocks if b < H - 1], rx12_vcr_end - 1)})
    oks.append({"level": "ok", "text": cleanings_text(*([_fmt_window(w, dates) for w in _windows(cl[p], dates)] for p in PAIRS))})
    if max(age["RX1-2"]) <= rx_max_age:
        oks.append({"level": "ok", "text": ages_text(max(age["RX1-2"]), rx_max_age, max(age["RX3-4"]))})
    if any(chg) and not off_day_changes:
        oks.append({"level": "ok", "text": WORKING_DAYS})
    if assumed_used:
        warns.append({"level": "warn", "text": assumed_text(assumed_used)})
    met = demand_check(fulfillment)
    (oks if met["level"] == "ok" else warns).append(met)

    pair_notes = {}
    for p in PAIRS:
        windows = [_fmt_window(w, dates) for w in _windows(cl[p], dates)]
        base = ("Cleaning: " + " and ".join(windows)) if windows else "No cleaning in this horizon"
        pair_notes[p] = "%s · age at plan end: %d days" % (base, age[p][H])

    total_tons = sum(produced.values())
    total_demand = sum(demand.values())
    met = sum(max(0, r["demand"] - r["shortage"]) for r in fulfillment)
    n_conf = len(conflicts)
    kpis = {
        "status": "Manual · no rule conflicts" if n_conf == 0 else "Manual · %d rule conflict%s" % (n_conf, "" if n_conf == 1 else "s"),
        "total_tons": total_tons,
        "fulfillment_pct": round(met / total_demand * 100.0, 1) if total_demand else 0.0,
        "shortage_tons": sum(r["shortage"] for r in fulfillment),
        "changeover_days": sum(chg),
        "solve_s": 0.0,
    }

    result = {
        "status": "feasible" if n_conf == 0 else "conflicts",
        "mode": "manual",
        "conflicts": n_conf,
        "solve_s": 0.0,
        "horizon_days": H,
        "start_date": dates[0].isoformat(),
        "grades": _grades_payload(cfg),
        "demand_used": {g: demand[g] for g in grades},
        "kpis": kpis,
        "fulfillment": fulfillment,
        "days": days,
        "pair_notes": pair_notes,
        "checks": conflicts + warns + oks,
        "assumptions": cfg.get("assumptions") or [],
    }
    if plan_inputs is not None:
        _attach_planning(result, plan_inputs, product_tons)
        result["disruptions"] = disruptions
        result["checks"].extend(changes.checks(disruptions))
    return result
