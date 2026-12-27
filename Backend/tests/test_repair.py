"""Edits judged before they are made, and the plans close to them that keep the plant rules."""

import itertools
import random
from datetime import date

import pytest
from fastapi.testclient import TestClient

from main import app
from optimization import manual, repair
from optimization.engine import solve
from optimization.repair import Closest, Rules, runs_of
from optimization.schemas import ChoicesRequest, EvaluateRequest, OptimizeRequest

MONDAY = "2027-01-04"
WEEKEND = {5, 6, 12, 13, 19, 20, 26, 27}


# ---- the day-by-day search, against every schedule there is ------------------

RULES = Rules(
    follows={"A": ["B", "V"], "B": ["A", "C"], "C": ["A"], "V": ["A", "W"], "W": ["A"]},
    shortest={"A": 2, "B": 3, "C": 1, "V": 1, "W": 2},
    vcr=frozenset("VW"), vcr_days=4, working=[day not in (3, 4) for day in range(10)])


def keeps_the_rules(days, past):
    runs, day = [], 0
    for run in runs_of(days):
        runs.append((run["grade"], day, day + run["days"] - 1))
        day += run["days"]
    for n, (grade, first, last) in enumerate(runs[:-1]):
        then = runs[n + 1][0]
        change = last + 1
        if change < len(past):
            continue
        if then not in RULES.follows[grade] or not RULES.working[change] or n and last - first + 1 < RULES.shortest[grade]:
            return False
        if grade in RULES.vcr and then not in RULES.vcr:
            start = first
            while start and days[start - 1] in RULES.vcr:
                start -= 1
            if change - start < RULES.vcr_days or not RULES.working[last]:
                return False
    return True


def cheapest(prices, past, wanted=lambda days: True):
    """The lowest price of all schedules that keep the rules, by trying every one."""
    best = None
    rest = len(prices) - len(past)
    for days in itertools.product("ABCVW", repeat=rest):
        days = (*past, *days)
        if keeps_the_rules(days, past) and wanted(days):
            price = sum(prices[d][g] for d, g in enumerate(days)) + repair.CHANGE * (len(runs_of(days)) - 1)
            best = price if best is None else min(best, price)
    return best


@pytest.mark.parametrize("seed", range(8))
def test_the_search_finds_the_cheapest_schedule_that_keeps_the_rules(seed):
    dice = random.Random(seed)
    wish = [dice.choice("ABCVW") for _ in range(7)]
    prices = [{g: 0 if g == wish[d] else dice.choice((1, 2)) for g in "ABCVW"} for d in range(7)]
    past = tuple(wish[:dice.choice((0, 1, 2))])
    search = Closest(RULES, prices, past)
    grade, first, last = dice.choice("ABVW"), 3, 4
    ways = {
        "some day": (search.through(grade, first, first, True, True), lambda days: days[first] == grade),
        "these days": (search.through(grade, first, last, True, True), lambda days: set(days[first:last + 1]) == {grade}),
        "from this day": (search.through(grade, first, last, False, True),
                          lambda days: set(days[first:last + 1]) == {grade} and days[first - 1] != grade),
        "exactly these days": (search.through(grade, first, last),
                               lambda days: set(days[first:last + 1]) == {grade} and grade not in (days[first - 1], days[last + 1])),
    }
    for name, (found, wanted) in ways.items():
        best = cheapest(prices, past, wanted)
        if best is None:
            assert found is None, name
            continue
        price, days = found
        assert keeps_the_rules(days, past) and wanted(days) and days[:len(past)] == past, name
        assert price == pytest.approx(best), name
        assert price == pytest.approx(sum(prices[d][g] for d, g in enumerate(days)) + repair.CHANGE * (len(runs_of(days)) - 1)), name


# ---- choices of a plan ---------------------------------------------------------

def question(choices, now, **extra):
    """`now` and the campaigns of a choice are written as [("BR150", 7), ...]."""
    runs = lambda plan: [{"grade": grade, "days": days} for grade, days in plan]  # noqa: E731
    body = ChoicesRequest(
        start_date=MONDAY, horizon_days=sum(days for _, days in now), campaigns=runs(now),
        initial={"grade": now[0][0], "remain_days": 0, "rx12_age": 10, "rx34_age": 10},
        choices=[{**choice, "campaigns": runs(choice["campaigns"])} if "campaigns" in choice else choice for choice in choices], **extra)
    return body.model_dump()


def ask(choices, now, **extra):
    return repair.judge_choices(question(choices, now, **extra))["choices"]


def judged(draft, now, **extra):
    """The rules a plan breaks, by the evaluator itself, with the cleanings and the pairs the answer has."""
    body = EvaluateRequest(start_date=MONDAY, horizon_days=sum(c["days"] for c in draft["campaigns"]),
                           initial={"grade": now[0][0], "remain_days": 0, "rx12_age": 10, "rx34_age": 10}, **draft, **extra)
    return [c["text"] for c in manual.evaluate(body.model_dump())["checks"] if c["level"] == "conflict"]


def runs(plan):
    return [(c["grade"], c["days"]) for c in plan["draft"]["campaigns"]]


NOW = [("BR150", 7), ("BR150L", 7), ("BR150", 14)]


def test_an_edit_that_keeps_the_rules_is_its_own_plan():
    (shorter,) = ask([{"campaigns": [("BR150", 7), ("BR150L", 9), ("BR150", 12)]}], NOW)
    assert shorter["breaks"] == []
    assert [plan["exact"] for plan in shorter["plans"]] == [True]
    assert runs(shorter["plans"][0]) == [("BR150", 7), ("BR150L", 9), ("BR150", 12)]


def test_an_edit_that_breaks_a_rule_comes_with_a_plan_that_keeps_them():
    # five days from Monday end on a Friday night, so the next product would start on Saturday
    keep = {"grade": "BR150L", "first": 7, "last": 11, "slide": 5}
    (five,) = ask([{"campaigns": [("BR150", 7), ("BR150L", 5), ("BR150", 16)], "keep": keep}], NOW, before=[{"grade": g, "days": d} for g, d in NOW])
    assert any("weekend" in text for text in five["breaks"])
    (plan,) = five["plans"]
    assert not plan["exact"]
    assert ("BR150L", 5) in runs(plan)
    assert judged(plan["draft"], NOW) == []
    # it starts on Wednesday and ends where it ended before
    assert runs(plan) == [("BR150", 9), ("BR150L", 5), ("BR150", 14)]


def test_the_cleaning_goes_where_the_vcr_products_end():
    now = [("BR150", 7), ("VCR412", 8), ("BR150", 13)]
    keep = {"grade": "VCR412", "first": 7, "last": 17, "then": ["BR150"]}
    (later,) = ask([{"campaigns": [("BR150", 7), ("VCR412", 11), ("BR150", 10)], "keep": keep}], now)
    (plan,) = later["plans"]
    assert {"pair": "RX3-4", "start": 18} in plan["draft"]["cleanings"]
    assert judged(plan["draft"], now) == []
    # a VCR campaign cannot end on a Sunday, whatever else changes
    (sunday, other_vcr) = ask([{"keep": {**keep, "last": 20}}, {"keep": {**keep, "last": 20, "then": None}}], now)
    assert sunday["plans"] == []
    # but VCR-412 can, when VCR-617 goes on with it
    assert [run[0] for run in runs(other_vcr["plans"][0])][:3] == ["BR150", "VCR412", "VCR617"]


def test_a_cleaning_by_itself_goes_only_where_the_rules_allow_it():
    # RX1-2 can work for ten more days, and RX3-4 for fifteen: one of them has to be cleaned
    body = {"start_date": MONDAY, "horizon_days": 28, "initial": {"grade": "BR150", "remain_days": 0, "rx12_age": 50, "rx34_age": 45},
            "campaigns": [{"grade": g, "days": d} for g, d in NOW], "arrange_reactors": True}
    draft = manual.draft_from_result(manual.evaluate(EvaluateRequest(**body).model_dump()))
    (now,) = [c["start"] for c in draft["cleanings"] if c["pair"] == "RX1-2"]
    choices = [{"cleaning": {"pair": "RX1-2", "was": now, "start": day}} for day in (2, 10, 21)]
    asked = repair.judge_choices(ChoicesRequest(**{**body, **draft}, choices=choices).model_dump())["choices"]
    # nothing works once ten and fifteen days are over and no cleaning is done
    assert [bool(answer["plans"]) for answer in asked] == [True, True, False]
    for day, answer in zip((2, 10), asked):
        (plan,) = answer["plans"]
        assert {"pair": "RX1-2", "start": day} in plan["draft"]["cleanings"]
        assert plan["draft"]["campaigns"] == draft["campaigns"]


def test_a_run_can_be_wished_without_saying_what_gives_way():
    choices = [{"keep": {"grade": "BR150B", "first": day, "last": day + 3, "later": True}} for day in range(8, 21)]
    answers = dict(zip(range(8, 21), ask(choices, NOW)))
    for day, answer in answers.items():
        if day in WEEKEND:
            assert answer["plans"] == []
            continue
        (plan,) = answer["plans"]
        days = [run["grade"] for run in plan["draft"]["campaigns"] for _ in range(run["days"])]
        assert days[day:day + 4] == ["BR150B"] * 4 and days[day - 1] != "BR150B"
        assert judged(plan["draft"], NOW) == []


def test_the_search_also_starts_with_the_later_runs_pushed_back():
    campaigns = [{"grade": grade, "days": days} for grade, days in (("BR150", 5), ("BR150B", 5), ("BR360B", 2), ("BR150", 16))]
    bench = repair.Bench(ChoicesRequest(start_date=MONDAY, horizon_days=28, campaigns=campaigns, before=campaigns, choices=[{}]).model_dump())
    pushed = runs_of(bench.pushed({"grade": "BR150B", "first": 5, "last": 12}))
    assert [(run["grade"], run["days"]) for run in pushed] == [("BR150", 5), ("BR150B", 8), ("BR360B", 2), ("BR150", 13)]
    # a run that gets shorter leaves room at the end, which the last product takes
    assert [run["days"] for run in runs_of(bench.pushed({"grade": "BR150B", "first": 5, "last": 6}))] == [5, 2, 2, 19]
    assert bench.pushed({"grade": "VCR617", "first": 5, "last": 6}) is None


# ---- what the planner has set before -----------------------------------------------

EARLY = [("BR150", 7), ("BR150B", 4), ("BR360B", 5), ("BR150", 12)]        # BR360B from Friday to Tuesday


def test_a_run_that_moves_leaves_its_old_days():
    # BR360B can only follow BR150B: without the move, a second BR150B run would be the smallest change
    keep = {"grade": "BR150B", "first": 14, "last": 17}
    taken_out = [("BR150", 7), ("BR360B", 5), ("BR150", 2), ("BR150B", 4), ("BR150", 10)]
    (moved,) = ask([{"campaigns": taken_out, "keep": {**keep, "was": 7}}], EARLY)
    (plan,) = moved["plans"]
    days = [grade for grade, n in runs(plan) for _ in range(n)]
    assert [day for day, grade in enumerate(days) if grade == "BR150B"] == [14, 15, 16, 17]
    assert judged(plan["draft"], EARLY) == []


def test_a_run_that_moves_a_little_pushes_the_later_ones():
    campaigns = [{"grade": grade, "days": days} for grade, days in EARLY]
    bench = repair.Bench(ChoicesRequest(start_date=MONDAY, horizon_days=28, campaigns=campaigns, before=campaigns, choices=[{}]).model_dump())
    later = runs_of(bench.pushed({"grade": "BR150B", "first": 9, "last": 12, "was": 7}))
    assert [(run["grade"], run["days"]) for run in later] == [("BR150", 9), ("BR150B", 4), ("BR360B", 5), ("BR150", 10)]
    earlier = runs_of(bench.pushed({"grade": "BR150B", "first": 4, "last": 7, "was": 7}))
    assert [run["days"] for run in earlier] == [4, 4, 5, 15]


def test_a_choice_leaves_what_was_set_before():
    held = {"grade": "BR360B", "first": 11, "last": 15, "least": True}
    keep = {"grade": "BR150B", "first": 10, "last": 13, "was": 7}
    cut = [("BR150", 10), ("BR150B", 4), ("BR360B", 2), ("BR150", 12)]
    loose, kept = ask([{"campaigns": cut, "keep": keep}, {"campaigns": cut, "keep": keep, "held": [held]}], EARLY)
    assert runs(loose["plans"][0])[2] == ("BR360B", 1) or runs(loose["plans"][0])[2][1] < 5
    (plan,) = kept["plans"]
    assert plan["undoes"] == [] and judged(plan["draft"], EARLY) == []
    assert dict(runs(plan)[1:3]) == {"BR150B": 4, "BR360B": runs(plan)[2][1]} and runs(plan)[2][1] >= 5


def test_a_product_that_still_fits_does_not_go_away():
    """BR150B later leaves no room for BR150L where it is. The closest plan has none; there is one that has."""
    plan = [("BR150", 5), ("BR150B", 7), ("BR150", 7), ("BR150L", 5), ("BR150", 4)]
    (choice,) = ask([{"campaigns": [("BR150", 12), ("BR150L", 2), ("BR150B", 7), ("BR150L", 3), ("BR150", 4)],
                      "keep": {"grade": "BR150B", "first": 14, "last": 20, "was": 5}}], plan, before=[{"grade": g, "days": d} for g, d in plan])
    assert choice["breaks"]
    assert runs(choice["plans"][0]) == [("BR150", 14), ("BR150B", 7), ("BR150", 2), ("BR150L", 5)]


def test_a_choice_says_what_it_undoes():
    # BR150B stays on its first day, so five days of BR360B after it would end on a Friday: they do not fit
    held = [{"grade": "BR150", "first": 0, "last": 6, "start": True, "least": True, "most": True},
            {"grade": "BR150B", "first": 7, "last": 11, "start": True, "least": True, "most": True}]
    now = [("BR150", 7), ("BR150B", 5), ("BR360B", 2), ("BR150", 14)]
    choice = {"campaigns": [("BR150", 7), ("BR150B", 5), ("BR360B", 1), ("BR150", 15)], "keep": {"grade": "BR360B", "first": 12, "last": 12, "slide": 5}}
    (answer,) = ask([{**choice, "held": held}], now)
    (plan,) = answer["plans"]
    assert plan["undoes"] and judged(plan["draft"], now) == []
    days = [grade for grade, n in runs(plan) for _ in range(n)]
    assert [not repair.is_kept(days, run) for run in held] == [i in plan["undoes"] for i in range(2)]


@pytest.mark.parametrize("run, kept", [
    ({"first": 7, "last": 10, "start": True, "least": True, "most": True}, True),
    ({"first": 6, "last": 9, "start": True}, False),
    ({"first": 6, "last": 9, "least": True}, True),
    ({"first": 7, "last": 12, "least": True}, False),
    ({"first": 7, "last": 8, "most": True}, False),
    ({"first": 8, "last": 9, "there": True}, True),
    ({"first": 9, "last": 11, "there": True}, False),
])
def test_what_was_set_is_kept_or_not(run, kept):
    days = [grade for grade, n in EARLY for _ in range(n)]
    assert repair.is_kept(days, {"grade": "BR150B", **run}) is kept


def test_days_that_are_over_stay_as_they_are():
    keep = {"grade": "BR150L", "first": 11, "last": 15, "slide": 5}
    (answer,) = ask([{"campaigns": [("BR150", 7), ("BR150L", 4), ("BR150", 17)]}, {"keep": keep}][:1], NOW, first_day=9)
    assert answer["breaks"]
    for plan in answer["plans"]:
        days = [run["grade"] for run in plan["draft"]["campaigns"] for _ in range(run["days"])]
        assert days[:9] == ["BR150"] * 7 + ["BR150L"] * 2


@pytest.fixture(scope="module")
def solved():
    """A plan of the made-up planning data."""
    req = OptimizeRequest(horizon_days=28, start_date="2026-11-09", use_planning_data=True, time_limit_s=5, num_search_workers=1)
    return req.model_dump(), manual.draft_from_result(solve(req.model_dump()))


def test_the_plans_of_a_choice_go_from_best_for_the_orders_to_fewest_changes(solved):
    req, draft = solved
    campaigns = draft["campaigns"]
    # the longest run a day shorter, and the next one a day longer
    at = max(range(len(campaigns) - 1), key=lambda i: campaigns[i]["days"])
    edit = [dict(c) for c in campaigns]
    edit[at]["days"] -= 1
    edit[at + 1]["days"] += 1
    body = {**req, **draft, "choices": [{"campaigns": edit}], "before": campaigns, "first_day": 0}
    (quick,) = repair.judge_choices({**body, "most": 1, "seconds": 0})["choices"]
    (long,) = repair.judge_choices({**body, "most": 3, "seconds": 2})["choices"]
    assert 1 <= len(long["plans"]) <= 3
    assert long["plans"][0]["orders_on_time"] >= quick["plans"][0]["orders_on_time"]
    for one, two in zip(long["plans"], long["plans"][1:]):
        assert (one["orders_on_time"], -one["late_tons"]) > (two["orders_on_time"], -two["late_tons"])
        assert one["days_changed"] > two["days_changed"]


def test_the_figures_of_a_choice_are_the_ones_of_the_evaluator(solved):
    req, draft = solved
    (answer,) = repair.judge_choices({**req, **draft, "choices": [{"campaigns": draft["campaigns"]}]})["choices"]
    result = manual.evaluate({**req, **draft, "arrange_reactors": True})
    late = [o["open_tons"] for o in result["planning"]["orders"] if o["status"] in ("late", "not_covered")]
    assert answer["breaks"] == []
    assert answer["orders_on_time"] == result["planning"]["kpis"]["orders_on_time"]
    assert answer["late_tons"] == pytest.approx(sum(late))
    assert answer["plans"][0]["total_tons"] == result["kpis"]["total_tons"]


# ---- the endpoint ------------------------------------------------------------------

BODY = {"start_date": MONDAY, "horizon_days": 14, "initial": {"grade": "BR150", "remain_days": 0},
        "campaigns": [{"grade": "BR150", "days": 14}]}


@pytest.mark.parametrize("wrong, status", [
    ({"choices": []}, 422),
    ({"choices": [{"keep": {"grade": "BR150", "first": 5, "last": 3}}]}, 422),
    ({"choices": [{"keep": {"grade": "BR999", "first": 3, "last": 5}}]}, 400),
    ({"choices": [{"keep": {"grade": "BR150L", "first": 12, "last": 16}}]}, 400),
    ({"choices": [{"campaigns": [{"grade": "BR150", "days": 3}]}]}, 400),
    ({"choices": [{"cleaning": {"pair": "RX3-4", "was": 3, "start": 5}}]}, 400),
])
def test_a_choice_that_makes_no_sense_is_refused(wrong, status):
    assert TestClient(app).post("/api/v1/optimize/choices", json={**BODY, **wrong}).status_code == status


def test_the_endpoint_answers_every_choice():
    answer = TestClient(app).post("/api/v1/optimize/choices", json={**BODY, "choices": [
        {"campaigns": [{"grade": "BR150", "days": 7}, {"grade": "BR150L", "days": 7}]}, {"keep": {"grade": "BR150B", "first": 7, "last": 10}}]})
    assert answer.status_code == 200
    first, second = answer.json()["choices"]
    assert first["plans"][0]["exact"] and not second["plans"][0]["exact"]
    assert set(first["plans"][0]) == {"draft", "exact", "days_changed", "orders_on_time", "late_tons", "total_tons", "undoes"}


def test_questions_about_one_plan_share_their_work_until_the_data_change(monkeypatch):
    """The answers are the same, and no schedule is judged twice; new orders are seen at once."""
    plan = [("BR150", 14), ("BR150B", 14)]
    asked = question([{"campaigns": plan}], plan)
    data = {"stock": 1}
    monkeypatch.setattr(repair.manual, "planning_inputs", lambda cfg, req: dict(data))
    first = repair.bench_for(asked)
    first.judge(first.now)
    assert repair.bench_for(question([{"campaigns": plan}, {"campaigns": plan}], plan)) is first
    assert repair.bench_for({**asked, "first_day": 3}) is not first
    targets = {**asked, "monthly_product_demand": {date(2027, 1, 1): {}}}
    assert repair.bench_for(targets) is repair.bench_for(dict(targets))
    with_data = repair.bench_for({**asked, "use_planning_data": True})
    assert repair.bench_for({**asked, "use_planning_data": True}) is with_data
    data["stock"] = 2
    assert repair.bench_for({**asked, "use_planning_data": True}) is not with_data


def test_only_the_last_plans_are_remembered():
    for day in range(repair.OPEN_PLANS + 3):
        repair.bench_for({**question([{"campaigns": [("BR150", 28)]}], [("BR150", 28)]), "first_day": day})
    assert len(repair._benches) == repair.OPEN_PLANS
