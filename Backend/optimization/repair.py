"""What a hand edit would do before it is made, and plans that keep the plant rules.

POST /api/v1/optimize/choices takes a list of edited schedules and tells for
each what it does for the orders and which rule it breaks. When it breaks one,
the answer has plans close to it that keep them all, so that a planner does not
have to try run after run.

The rules on the order of the products (which may follow which, shortest runs,
changes on working days, length and end of a VCR campaign) only look at
neighbouring days, so the closest schedules that keep them are found day by day
(`Closest`). The reactors and the orders are judged like any other edit, by
optimization/manual.py; a schedule that breaks a rule there is left out.
"""

import time
from itertools import accumulate, zip_longest
from operator import itemgetter
from typing import Dict, Iterable, List, NamedTuple, Optional, Sequence, Tuple

from optimization import manual, product_split
from optimization.engine import _load_config, grade_days

CHANGE = 0.01           # among equally close schedules the one with fewer runs
GO_BACK = 0.5           # a day that goes back to the plan before the edits is half a change
NEVER = float("inf")
PRICE = itemgetter(0)
CLOSE_ONES = 6          # judged for each choice, the closest first
STEP = 12               # judged for each step to a plan that is better for the orders

Prices = List[Dict[str, float]]


class Rules(NamedTuple):
    follows: Dict[str, List[str]]   # the grades that may come after a grade
    shortest: Dict[str, int]
    vcr: frozenset
    vcr_days: int                   # the shortest VCR campaign
    working: List[bool]             # days on which the grade may change


def rules_of(cfg: dict, off: Sequence[bool]) -> Rules:
    follows: Dict[str, List[str]] = {g: [] for g in cfg["grades"]}
    for t in cfg["transitions"]:
        follows[t["from"]].append(t["to"])
    any_day = not cfg["calendar"].get("changeover_weekdays_only", True)
    return Rules(
        follows, {g: int(v["min_run_days"]) for g, v in cfg["grades"].items()},
        frozenset((cfg["vcr"]["entry_grade"], cfg["vcr"]["internal_switch"]["to"])),
        int(cfg["vcr"]["min_total_days"]), [any_day or not o for o in off])


class State(NamedTuple):
    """What the rules want to know about a day: both counts only go as far as a rule asks for."""
    grade: str
    run: int            # days of the run so far
    vcr: int            # days of the VCR campaign so far


class Closest:
    """The cheapest schedules that keep the rules, when every grade has a price on every day.

    A grade without a price is not possible that day. The days of `past` are
    over: they stay as they are, whatever the rules say about them.
    """

    def __init__(self, rules: Rules, prices: Prices, past: Sequence[str]):
        self.rules, self.prices, self.past = rules, prices, past
        self._next = [self._moves(day) for day in range(len(prices))]
        # the first run was on before the plan: it may end on any day
        first = {State(g, rules.shortest[g], 1 if g in rules.vcr else 0): (price, None)
                 for g, price in prices[0].items() if not past or g == past[0]}
        self.arrive = [first]               # day -> state -> (price of the days up to it, state of the day before)
        for day in range(1, len(prices)):
            reached: Dict[State, tuple] = {}
            for state, (total, _) in self.arrive[-1].items():
                for then, price in self._after(state, day):
                    if then not in reached or total + price < reached[then][0]:
                        reached[then] = (total + price, state)
            self.arrive.append(reached)
        self._onward: Dict[tuple, tuple] = {}

    def _moves(self, day: int) -> Iterable[str]:
        return (self.past[day],) if day < len(self.past) else self.prices[day]

    def _after(self, state: State, day: int) -> List[Tuple[State, float]]:
        """The states a schedule may have on `day` when it had `state` the day before, with their prices."""
        rules, out = self.rules, []
        for grade in self._next[day]:
            price = self.prices[day].get(grade)
            if price is None:
                continue
            if grade == state.grade:
                vcr = min(state.vcr + 1, rules.vcr_days) if state.vcr else 0
                out.append((State(grade, min(state.run + 1, rules.shortest[grade]), vcr), price))
                continue
            ends_vcr = state.vcr and grade not in rules.vcr
            if day >= len(self.past) and (
                    grade not in rules.follows[state.grade] or not rules.working[day] or state.run < rules.shortest[state.grade]
                    or ends_vcr and (state.vcr < rules.vcr_days or not rules.working[day - 1])):
                continue
            out.append((State(grade, 1, min(state.vcr + 1, rules.vcr_days) if grade in rules.vcr else 0), price + CHANGE))
        return out

    def _rest(self, state: State, day: int, then: Optional[frozenset] = None) -> Tuple[float, Optional[State]]:
        """The cheapest way from `state` on `day` to the end of the plan: its price and the next state. `then`: the grades the next day may have."""
        if day == len(self.prices) - 1:
            return 0.0, None
        key = (day, state, then)
        if key not in self._onward:
            self._onward[key] = min(
                ((price + self._rest(onward, day + 1)[0], onward) for onward, price in self._after(state, day + 1)
                 if then is None or onward.grade in then), key=PRICE, default=(NEVER, None))
        return self._onward[key]

    def _whole(self, before: Optional[State], first: int, state: State, last: int, then: Optional[frozenset]) -> tuple:
        """The grades of all days: the cheapest way to `before`, the grade of `state` from `first` to `last`, and the cheapest rest."""
        head, day = [], first - 1
        while before is not None:
            head.append(before.grade)
            before = self.arrive[day][before][1]
            day -= 1
        tail, day, onward = [], last, self._rest(state, last, then)[1]
        while onward is not None:
            tail.append(onward.grade)
            day += 1
            onward = self._rest(onward, day)[1]
        return (*reversed(head), *[state.grade] * (last - first + 1), *tail)

    def through(self, grade: str, first: int, last: int, earlier: bool = False, later: bool = False,
                then: Optional[Iterable[str]] = None) -> Optional[Tuple[float, tuple]]:
        """The cheapest schedule with a run of `grade` on these days; None when there is none.

        `earlier`: the run may have started before `first`; `later`: it may go
        on after `last`. If not, `then` are the grades that may follow it (any).
        """
        onward = None if later else frozenset(then or self.rules.follows) - {grade}
        if first == 0 or earlier:
            starts = [(total, state, before) for state, (total, before) in self.arrive[first].items() if state.grade == grade]
        else:
            starts = [(total + price, state, before) for before, (total, _) in self.arrive[first - 1].items() if before.grade != grade
                      for state, price in self._after(before, first) if state.grade == grade]
        ways = []
        for total, state, before in starts:
            for day in range(first + 1, last + 1):
                state, price = next(((then, price) for then, price in self._after(state, day) if then.grade == grade), (state, NEVER))
                total += price
            ways.append((total + self._rest(state, last, onward)[0], state, before))
        price, state, before = min(ways, key=PRICE, default=(NEVER, None, None))
        return None if price == NEVER else (price, self._whole(before, first, state, last, onward))


def runs_of(grades: Sequence[str]) -> List[dict]:
    out: List[dict] = []
    for grade in grades:
        if out and out[-1]["grade"] == grade:
            out[-1]["days"] += 1
        else:
            out.append({"grade": grade, "days": 1})
    return out


class Judged(NamedTuple):
    grades: tuple
    result: dict            # what the evaluator says about it
    on_time: int
    late_tons: float
    waiting: float          # tons late times days late
    total_tons: int
    changed: int            # days that differ from the plan before the edits
    broken: List[str]       # rules broken on days that are not over

    @property
    def service(self) -> tuple:
        """What the orders get; lower is better."""
        return -self.on_time, round(self.late_tons)

    @property
    def rank(self) -> tuple:
        """Of two that are as good for the orders, the one with fewer changes."""
        return *self.service, self.changed, self.waiting


class Bench:
    """Judges schedules of one request: what they have in common is read once, and no schedule is judged twice."""

    def __init__(self, req: dict):
        self.cfg = _load_config()
        product_split.load_and_prepare(req)
        dates, off = manual.plan_days(self.cfg, req)
        self.req, self.days, self.rules = req, len(dates), rules_of(self.cfg, off)
        self.first_day = max(0, min(int(req.get("first_day") or 0), self.days - 1))
        self.before = self.grades_of(req["before"]) if req.get("before") else None
        self._seen: dict = {}
        self._judged: Dict[tuple, Judged] = {}
        self._near: Dict[tuple, Closest] = {}

    def grades_of(self, campaigns: List[dict]) -> tuple:
        return tuple(grade_days(campaigns, self.cfg["grades"], self.days))

    def judge(self, grades: tuple) -> Judged:
        if grades not in self._judged:
            self._judged[grades] = self._judge(grades, self.req, self._seen)
        return self._judged[grades]

    def _judge(self, grades: tuple, req: dict, seen: dict) -> Judged:
        result = manual._evaluate(self.cfg, {**req, "campaigns": runs_of(grades), "arrange_reactors": True}, seen)
        planning = result.get("planning")
        late = [o["open_tons"] for o in planning["orders"] if o["status"] in ("late", "not_covered")] if planning else []
        return Judged(
            grades, result,
            planning["kpis"]["orders_on_time"] if planning else 0,
            sum(late) if planning else result["kpis"]["shortage_tons"],
            planning["kpis"]["late_ton_days"] if planning else 0,
            result["kpis"]["total_tons"], sum(a != b for a, b in zip(grades, self.before or grades)),
            [c["text"] for c in result["checks"]
             if c["level"] == "conflict" and max(c["days"], default=self.days) >= self.first_day])

    def clean_on(self, now: Judged, pair: str, was: int, start: int) -> List[Judged]:
        """The plan `now` with one of its cleanings on another day; empty when that breaks a rule or takes one more cleaning."""
        given = self.req.get("cleanings") or []
        if (pair, was) not in [(c["pair"], c["start"]) for c in given]:
            raise ValueError("no cleaning of %s starts on day %d" % (pair, was))
        if start >= self.days:
            raise ValueError("the cleaning starts after the plan")
        moved = [{**c, "start": start, "must": True} if (c["pair"], c["start"]) == (pair, was) else c for c in given]
        # the reactors that are known already belong to the cleanings as they were
        plan = self._judge(now.grades, {**self.req, "cleanings": moved}, {k: v for k, v in self._seen.items() if k == "inputs"})
        cleanings = manual.draft_from_result(plan.result)["cleanings"]
        there = {"pair": pair, "start": start} in cleanings and len(cleanings) <= len(given)
        return [plan] if there and set(plan.broken) <= set(now.broken) else []

    def _closest(self, prices: Prices, past: Sequence[str]) -> Closest:
        # the run that is on when the plan starts has to reach its shortest length
        initial = self.req.get("initial") or {}
        grade = initial.get("grade") or next(iter(self.rules.follows))
        for day in range(min(int(initial.get("remain_days") or 0), self.days)):
            prices[day] = {grade: prices[day][grade]}
        return Closest(self.rules, prices, past)

    def close_to(self, grades: tuple, keep: Optional[dict]) -> List[tuple]:
        """Schedules that keep the rules, in turns the ones closest to `grades` and to the plan before the edits."""
        before = self.before or grades
        lists = [self._ways(self._between(one, other), keep) for one, other in dict.fromkeys(((grades, before), (before, grades)))]
        return list(dict.fromkeys(g for ways in zip_longest(*lists) for g in ways if g))

    def pushed(self, keep: dict) -> Optional[tuple]:
        """The plan before the edits with the wished run on its days, when the runs after it keep their lengths and move with it. The end of the plan cuts them."""
        runs, first = runs_of(self.before or ()), int(keep["first"])
        starts = list(accumulate((run["days"] for run in runs), initial=0))
        mine = [i for i, run in enumerate(runs) if run["grade"] == keep["grade"]]
        if not mine:
            return None
        at = min(mine, key=lambda i: abs(starts[i] - first))
        days = [*self.before[:first], *[keep["grade"]] * (int(keep["last"]) - first + 1), *self.before[starts[at + 1]:]]
        return tuple((days + days[-1:] * self.days)[:self.days])

    def _between(self, one: tuple, other: tuple) -> Closest:
        """Close to `one`; where that does not work, rather like `other` than like neither."""
        if (one, other) not in self._near:
            self._near[one, other] = self._closest(
                [{g: 0 if g == one[d] else GO_BACK if g == other[d] else 1 for g in self.rules.follows} for d in range(self.days)],
                one[:self.first_day])
        return self._near[one, other]

    def _ways(self, closest: Closest, keep: Optional[dict]) -> List[tuple]:
        """The cheapest schedule for each place of the wished run; without a wish, for each grade on each day."""
        ways = [closest.through(*place) for place in self._places(keep)] if keep else [
            closest.through(grade, day, day, True, True) for day in range(self.first_day, self.days) for grade in self.rules.follows]
        cheapest: Dict[tuple, float] = {}
        for price, grades in filter(None, ways):
            cheapest[grades] = min(price, cheapest.get(grades, price))
        return sorted(cheapest, key=cheapest.get)

    def _places(self, keep: dict) -> List[tuple]:
        """Where the wished run may lie, its own place first. It is never shorter than its shortest run."""
        grade, first, last, earlier, later = keep["grade"], int(keep["first"]), int(keep["last"]), bool(keep.get("earlier")), bool(keep.get("later"))
        if grade not in self.rules.shortest:
            raise ValueError("unknown grade %r" % grade)
        if last >= self.days:
            raise ValueError("the run to keep ends after the plan")
        if not earlier and not later:
            last = max(last, first + self.rules.shortest[grade] - 1)
        slide = int(keep.get("slide") or 0)
        return [(grade, first + by, min(last + by, self.days - 1), earlier, later, keep.get("then")) for by in sorted(range(-slide, slide + 1), key=abs)
                if not by or first + by >= max(self.first_day, 1) and last + by < self.days]

    def better_for_orders(self, plan: Judged, keep: Optional[dict], until: float) -> List[Judged]:
        """The plans on the way from `plan` to one nearby that small changes cannot make better for the orders."""
        found: List[Judged] = []
        while time.monotonic() < until:
            prices = [{g: g != plan.grades[d] for g in self.rules.follows} for d in range(self.days)]
            if keep:
                grade, first, last = self._here(plan.grades, keep)
                for day in range(first, last + 1):
                    prices[day] = {grade: 0}
                if first and not keep.get("earlier"):
                    del prices[first - 1][grade]
                if last + 1 < self.days and not keep.get("later"):
                    prices[last + 1] = {g: p for g, p in prices[last + 1].items() if g in (keep.get("then") or prices[last + 1]) and g != grade}
            around = [g for g in self._ways(self._closest(prices, plan.grades[:self.first_day]), None) if g not in self._judged]
            step = []
            for grades in around[:STEP]:
                if time.monotonic() > until:
                    break
                step.append(self.judge(grades))
            step = [p for p in step if not p.broken]
            found += step
            best = min(step, key=lambda p: p.rank, default=plan)
            if best.service >= plan.service:
                break
            plan = best
        return found

    @staticmethod
    def _here(grades: Sequence[str], keep: dict) -> Tuple[str, int, int]:
        """The days of the wished run in a schedule."""
        grade, first, last = keep["grade"], int(keep["first"]), int(keep["last"])
        if keep.get("earlier") or keep.get("later"):
            return grade, first, last               # the days that were asked for; the run may be longer
        day, places = 0, []
        for run in runs_of(grades):
            if run["grade"] == grade:
                places.append((grade, day, day + run["days"] - 1))
            day += run["days"]
        return min(places, key=lambda place: abs(place[1] - first))


def worth_a_look(plans: List[Judged], most: int) -> List[Judged]:
    """The best plan for the orders, then the ones that get by with fewer changes and are the best among those."""
    front: List[Judged] = []
    for plan in sorted(plans, key=lambda p: (p.changed, p.rank)):
        if not front or plan.service < front[-1].service:
            front.append(plan)
    front.reverse()
    if len(front) > most:
        # the last one has the fewest changes; before it the ones that gain the most orders for each day changed
        least, others = front[-1], front[1:-1]
        gain = sorted(others, key=lambda p: (least.on_time - p.on_time) / (p.changed - least.changed))[:max(0, most - 2)]
        front = [front[0], *(p for p in others if p in gain), least][:most]
    return front


def judge_choices(req: dict) -> dict:
    """For every schedule in `choices`: its figures, the rules it breaks, and up to `most` plans that keep them.

    A choice that keeps the rules is its own plan (`exact`); the others get the
    closest plans that do. `keep` in a choice is the run the planner wants, a
    grade on some days: it keeps its length and may slide by `keep.slide` days,
    unless it may start `earlier` or end `later` than on these days; `keep.then`
    are the grades that may follow it.
    A choice without campaigns is the plan on screen with that run in it, or
    with one of its cleanings on another day (`cleaning`).
    The days before `first_day` are over. `before` is the plan before the edits:
    where a choice has to give way, a plan rather goes back to that one than to
    something new. `seconds` for a choice that breaks a rule go into plans that
    are further away but better for the orders. Raises ValueError like the evaluator.
    """
    bench = Bench(req)
    most, seconds = int(req.get("most") or 1), float(req.get("seconds") or 0)
    out = []
    for choice in req["choices"]:
        until, keep = time.monotonic() + seconds, choice.get("keep")
        asked = bench.judge(bench.grades_of(choice.get("campaigns") or req["campaigns"]))
        exact = bool(choice.get("campaigns")) and not asked.broken
        if choice.get("cleaning"):
            plans = bench.clean_on(asked, **choice["cleaning"])
        else:
            plans = [asked] if exact else []
            # a search only sees what is around its first plan: with time for it, there are two of them
            for wanted in () if exact else dict.fromkeys([asked.grades, bench.pushed(keep)] if seconds and keep else [asked.grades]):
                close = bench.close_to(wanted, keep)[:2 * CLOSE_ONES if seconds else CLOSE_ONES] if wanted else ()
                near = [plan for plan in map(bench.judge, close) if not plan.broken]
                plans += near
                if near and seconds:
                    plans += bench.better_for_orders(min(near, key=lambda p: p.rank), keep, until)
        best = worth_a_look(plans, most) if most > 1 else [asked] if exact else sorted(plans, key=lambda p: p.rank)[:1]
        out.append({
            "orders_on_time": asked.on_time, "late_tons": asked.late_tons, "breaks": asked.broken,
            "plans": [{"draft": manual.draft_from_result(p.result), "exact": exact and p is asked, "days_changed": p.changed, "orders_on_time": p.on_time,
                       "late_tons": p.late_tons, "total_tons": p.total_tons} for p in best]})
    return {"choices": out}
