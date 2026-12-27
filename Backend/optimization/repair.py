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

import threading
import time
from collections import OrderedDict
from itertools import zip_longest
from operator import itemgetter
from typing import Dict, Iterable, List, NamedTuple, Optional, Sequence, Set, Tuple

from optimization import manual, product_split
from optimization.engine import _load_config, grade_days

CHANGE = 0.01           # among equally close schedules the one with fewer runs
GO_BACK = 0.5           # a day that goes back to the plan before the edits is half a change
NEVER = float("inf")
PRICE = itemgetter(0)
CLOSE_ONES = 6          # judged for each choice, the closest first
AROUND = 7              # days to look for a place for a run that has to be there
STEP = 12               # judged for each step to a plan that is better for the orders
OPEN_PLANS = 6          # plans whose questions share what was worked out before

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
    """What the rules want to know about a day."""
    grade: str
    left: int           # days the run has to go on before it may end
    vcr: int            # days of the VCR campaign so far; it is only counted as far as a rule asks for


class Closest:
    """The cheapest schedules that keep the rules, when every grade has a price on every day.

    A grade without a price is not possible that day. The days of `past` are
    over: they stay as they are, whatever the rules say about them. `lengths`
    has the days a run needs at least, by its grade and its first day, where
    that is more than its shortest run.
    """

    def __init__(self, rules: Rules, prices: Prices, past: Sequence[str], lengths: Optional[Dict[str, List[int]]] = None):
        self.rules, self.prices, self.past, self.lengths = rules, prices, past, lengths or {}
        self._next = [self._moves(day) for day in range(len(prices))]
        # the first run was on before the plan: it may end on any day
        first = {State(g, 0, 1 if g in rules.vcr else 0): (price, None)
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

    def _length(self, grade: str, first: int) -> int:
        """The days a run of `grade` needs that starts on day `first`."""
        return self.lengths[grade][first] if grade in self.lengths else self.rules.shortest[grade]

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
                out.append((State(grade, max(state.left - 1, 0), vcr), price))
                continue
            ends_vcr = state.vcr and grade not in rules.vcr
            if day >= len(self.past) and (
                    grade not in rules.follows[state.grade] or not rules.working[day] or state.left
                    or ends_vcr and (state.vcr < rules.vcr_days or not rules.working[day - 1])):
                continue
            out.append((State(grade, self._length(grade, day) - 1, min(state.vcr + 1, rules.vcr_days) if grade in rules.vcr else 0), price + CHANGE))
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


def places_of(grades: Sequence[str], grade: str) -> List[Tuple[int, int]]:
    """First and last day of every run of `grade`."""
    day, out = 0, []
    for run in runs_of(grades):
        if run["grade"] == grade:
            out.append((day, day + run["days"] - 1))
        day += run["days"]
    return out


def is_kept(grades: Sequence[str], run: dict) -> bool:
    """Is a run that the planner has set before still the way it was set?"""
    grade, first, last = run["grade"], run["first"], run["last"]
    if run.get("there"):
        return all(g == grade for g in grades[first:last + 1])
    mine = min(places_of(grades, grade), key=lambda place: abs(place[0] - first), default=None)
    if mine is None:
        return False
    days, wanted = mine[1] - mine[0], last - first
    return not (run.get("start") and mine[0] != first or run.get("least") and days < wanted or run.get("most") and days > wanted)


def is_kept_all(grades: Sequence[str], held: Iterable[dict]) -> bool:
    return all(is_kept(grades, run) for run in held)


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
        self.now = self.grades_of(req["campaigns"])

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
        plan = self._judge(now.grades, {**self.req, "cleanings": moved}, {"inputs": self._seen["inputs"]} if "inputs" in self._seen else {})
        cleanings = manual.draft_from_result(plan.result)["cleanings"]
        there = {"pair": pair, "start": start} in cleanings and len(cleanings) <= len(given)
        return [plan] if there and set(plan.broken) <= set(now.broken) else []

    def _closest(self, prices: Prices, past: Sequence[str], keep: Optional[dict] = None, held: Sequence[dict] = ()) -> Closest:
        """`held`: runs that stay as the planner has set them. A run that moves leaves the days it had (`keep.was`)."""
        # the run that is on when the plan starts has to reach its shortest length
        initial = self.req.get("initial") or {}
        grade = initial.get("grade") or next(iter(self.rules.follows))
        for day in range(min(int(initial.get("remain_days") or 0), self.days)):
            prices[day] = {grade: prices[day][grade]}

        def never(grade: str, day: int) -> None:
            if len(past) <= day < self.days:
                prices[day].pop(grade, None)

        def always(grade: str, first: int, last: int) -> None:
            for day in range(max(first, len(past)), min(last + 1, self.days)):
                prices[day] = {g: p for g, p in prices[day].items() if g == grade}

        if keep and keep.get("was") is not None:
            for day in range(*self._moving(keep)):
                if not keep["first"] <= day <= keep["last"]:
                    never(keep["grade"], day)
        lengths: Dict[str, List[int]] = {}
        for run in held:
            grade, first, last = run["grade"], run["first"], run["last"]
            if run.get("there"):
                always(grade, first, last)
                continue
            if run.get("start"):
                always(grade, first, last if run.get("least") else first)
                never(grade, first - 1)
                if run.get("most"):
                    never(grade, last + 1)
            if run.get("least"):
                # another run of the grade needs no more than its shortest length
                others = [place[0] for place in places_of(self.now, grade) if place[0] != first]
                mine = lengths.setdefault(grade, [self.rules.shortest[grade]] * self.days)
                for day in range(self.days):
                    if all(abs(day - first) <= abs(day - other) for other in others):
                        mine[day] = max(mine[day], last - first + 1)
        return Closest(self.rules, prices, past, lengths)

    def close_to(self, grades: tuple, keep: Optional[dict], held: Sequence[dict] = ()) -> List[tuple]:
        """Schedules that keep the rules, in turns the ones closest to `grades` and to the plan before the edits."""
        before = self.before or grades
        lists = [self._ways(self._between(one, other, keep, held), keep) for one, other in dict.fromkeys(((grades, before), (before, grades)))]
        close = dict.fromkeys(g for ways in zip_longest(*lists) for g in ways if g)
        if keep and keep.get("was") is not None:        # a run that moves does not leave a copy of itself
            most = len(places_of(self.now, keep["grade"]))
            return [g for g in close if len(places_of(g, keep["grade"])) <= most]
        return list(close)

    def with_run(self, starts: Iterable[Optional[tuple]], keep: Optional[dict], held: List[dict]) -> List[Judged]:
        """Plans that keep all of `held`, where the closest ones leave out a run: it is put on every day near its place, the nearest first."""
        loose = [run for run in held if run.get("least") and not run.get("start") and not run.get("there")]
        found: List[Judged] = []
        for run in loose[-1:]:
            others, length = [r for r in held if r is not run], run["last"] - run["first"]
            for wanted in filter(None, starts):
                first = min((place[0] for place in places_of(wanted, run["grade"])), key=lambda day: abs(day - run["first"]), default=run["first"])
                days = [d for d in range(first - AROUND, first + AROUND + 1) if max(self.first_day, 1) <= d < self.days - length and self.rules.working[d]]
                for day in sorted(days, key=lambda d: abs(d - first)):
                    there = {**run, "first": day, "last": day + length, "start": True}
                    for grades in self.close_to(wanted, keep, [*others, there])[:2]:
                        plan = self.judge(grades)
                        if not plan.broken and is_kept_all(grades, held):
                            found.append(plan)
                    if len(found) >= 3:
                        return found
        return found

    def _moving(self, keep: dict) -> Tuple[int, int]:
        """The days of the run that moves, before it does: the first one, and the one after its last."""
        for first, last in places_of(self.now, keep["grade"]):
            if first == keep["was"]:
                return first, last + 1
        raise ValueError("no run of %s starts on day %d" % (keep["grade"], keep["was"]))

    def pushed(self, keep: dict) -> Optional[tuple]:
        """The plan before the edits with the wished run on its days, when the runs after it keep their lengths and move with it. The end of the plan cuts them.

        A run that moves is taken from the plan on screen, and the run before it fills the days it leaves.
        """
        grade, first = keep["grade"], int(keep["first"])
        if keep.get("was") is not None:
            start, after = self._moving(keep)
            grades = self.now
            if not start:
                return None
            head = (*grades[:min(start, first)], *grades[start - 1:start] * (first - start))
        else:
            grades = self.before or ()
            mine = places_of(grades, grade)
            if not mine:
                return None
            head, after = grades[:first], min(mine, key=lambda place: abs(place[0] - first))[1] + 1
        days = [*head, *[grade] * (int(keep["last"]) - first + 1), *grades[after:]]
        return tuple((days + days[-1:] * self.days)[:self.days])

    def _between(self, one: tuple, other: tuple, keep: Optional[dict] = None, held: Sequence[dict] = ()) -> Closest:
        """Close to `one`; where that does not work, rather like `other` than like neither."""
        moves = keep if keep and keep.get("was") is not None else None
        key = one, other, repr(moves), repr(held)
        if key not in self._near:
            self._near[key] = self._closest(
                [{g: 0 if g == one[d] else GO_BACK if g == other[d] else 1 for g in self.rules.follows} for d in range(self.days)],
                one[:self.first_day], moves, held)
        return self._near[key]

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

    def better_for_orders(self, plan: Judged, keep: Optional[dict], until: float, held: Sequence[dict] = ()) -> List[Judged]:
        """The plans on the way from `plan` to one nearby that small changes cannot make better for the orders."""
        found: List[Judged] = []
        while time.monotonic() < until:
            prices = [{g: g != plan.grades[d] for g in self.rules.follows} for d in range(self.days)]
            if keep:
                grade, first, last = self._here(plan.grades, keep)
                for day in range(first, last + 1):
                    prices[day] = {grade: 0}
                if first and not keep.get("earlier"):
                    prices[first - 1].pop(grade, None)
                if last + 1 < self.days and not keep.get("later"):
                    prices[last + 1] = {g: p for g, p in prices[last + 1].items() if g in (keep.get("then") or prices[last + 1]) and g != grade}
            around = [g for g in self._ways(self._closest(prices, plan.grades[:self.first_day], keep, held), None) if g not in self._judged]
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
        return grade, *min(places_of(grades, grade), key=lambda place: abs(place[0] - first))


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


def placed(grades: tuple, run: dict) -> dict:
    """A run that was set, with the days it has in a schedule that keeps it."""
    if run.get("start") or run.get("there"):
        return run
    length = run["last"] - run["first"]
    first = min((first for first, last in places_of(grades, run["grade"]) if last - first >= length), key=lambda day: abs(day - run["first"]), default=run["first"])
    return {**run, "first": first, "last": first + length, "start": True}


def lost_in(plan: Judged, made: Set[str], first_day: int) -> Set[str]:
    """Products of `made` that a plan no longer makes from `first_day` on."""
    return made - set(plan.grades[first_day:])


def plans_for(bench: Bench, asked: Judged, keep: Optional[dict], held: List[dict], made: Set[str], seconds: float) -> List[Judged]:
    """Plans close to `asked` that keep the rules, with as much of what the planner has set before as is possible.

    The closest plans may leave out a product of `made`: then there are also plans that find a place for it.
    """
    until, moves = time.monotonic() + seconds, bool(keep) and keep.get("was") is not None
    # a search only sees what is around its first plan: where runs have to make room, there are two of them
    starts = dict.fromkeys([asked.grades, bench.pushed(keep)] if keep and (seconds or moves or held) else [asked.grades])
    found: List[Judged] = []
    # all of it; if that is not possible what was set last; if not even that, none of it
    for some in [held, held[-1:], []][0 if len(held) > 1 else 2 - len(held):]:
        for wanted in filter(None, starts):
            close = bench.close_to(wanted, keep, some)
            near = [plan for plan in map(bench.judge, close[:2 * CLOSE_ONES if seconds else CLOSE_ONES]) if not plan.broken]
            found += near
            if near and seconds:
                found += bench.better_for_orders(min(near, key=lambda p: p.rank), keep, until, some)
        if not any(is_kept_all(plan.grades, some) for plan in found):
            found += bench.with_run(starts, keep, some)
        good = [plan for plan in found if is_kept_all(plan.grades, some)]
        if good:
            best = min(good, key=lambda plan: (len(lost_in(plan, made, bench.first_day)), plan.rank))
            settled = [placed(best.grades, run) for run in some]
            for grade in sorted(lost_in(best, made, bench.first_day)):
                first = places_of(bench.now, grade)[-1][0] if grade in bench.now else bench.first_day
                run = {"grade": grade, "first": first, "last": first + bench.rules.shortest[grade] - 1, "least": True}
                found += bench.with_run([best.grades, *starts], keep, [*settled, run])
            break
    return found


_benches: "OrderedDict[str, Bench]" = OrderedDict()
_lock = threading.Lock()


def bench_for(req: dict) -> Bench:
    """A planner asks many questions about one plan: the later ones go on with what the first ones have worked out.

    The planning data are read for every question. When they have changed, everything is worked out again.
    """
    bench = Bench(req)
    key = repr({k: v for k, v in bench.req.items() if k not in ("choices", "most", "seconds")})
    if bench.req.get("use_planning_data"):
        bench._seen["inputs"] = manual.planning_inputs(bench.cfg, bench.req)
    with _lock:
        known = _benches.get(key)
        if known is None or known.cfg != bench.cfg or known._seen.get("inputs") != bench._seen.get("inputs"):
            _benches[key] = known = bench
        _benches.move_to_end(key)
        while len(_benches) > OPEN_PLANS:
            _benches.popitem(last=False)
    return known


def judge_choices(req: dict) -> dict:
    """For every schedule in `choices`: its figures, the rules it breaks, and up to `most` plans that keep them.

    A choice that keeps the rules is its own plan (`exact`); the others get the
    closest plans that do. `keep` in a choice is the run the planner wants, a
    grade on some days: it keeps its length and may slide by `keep.slide` days,
    unless it may start `earlier` or end `later` than on these days; `keep.then`
    are the grades that may follow it. A run that moves starts on day `keep.was`
    now, and leaves the days it has.
    A choice without campaigns is the plan on screen with that run in it, or
    with one of its cleanings on another day (`cleaning`).
    `held` are runs the planner has set before. A plan leaves them as they are;
    where the rules do not allow that, `undoes` has their places in the list.
    The days before `first_day` are over. `before` is the plan before the edits:
    where a choice has to give way, a plan rather goes back to that one than to
    something new. `seconds` for a choice that breaks a rule go into plans that
    are further away but better for the orders. Raises ValueError like the evaluator.
    """
    bench = bench_for(req)
    most, seconds = int(req.get("most") or 1), float(req.get("seconds") or 0)
    out = []
    for choice in req["choices"]:
        held = choice.get("held") or []
        asked = bench.judge(bench.grades_of(choice.get("campaigns") or req["campaigns"]))
        made = set((bench.before if choice.get("keep") and bench.before else asked.grades)[bench.first_day:])
        undone = lambda plan: [i for i, run in enumerate(held) if not is_kept(plan.grades, run)]  # noqa: B023,E731
        if choice.get("cleaning"):
            plans = bench.clean_on(asked, **choice["cleaning"])
        else:
            plans = [asked] if choice.get("campaigns") and not asked.broken else []
            if not plans or undone(asked):
                plans += plans_for(bench, asked, choice.get("keep"), held, made, seconds)
        # what the planner wants comes first, then that no product goes away (but for one that was taken out), then the orders
        cost = lambda plan: (len(undone(plan)), len(lost_in(plan, made, bench.first_day)))  # noqa: B023,E731
        least = min(map(cost, plans), default=None)
        plans = [plan for plan in plans if cost(plan) == least]
        exact = not choice.get("cleaning") and any(plan is asked for plan in plans)
        best = worth_a_look(plans, most) if most > 1 else [asked] if exact else sorted(plans, key=lambda p: p.rank)[:1]
        out.append({
            "orders_on_time": asked.on_time, "late_tons": asked.late_tons, "breaks": asked.broken,
            "plans": [{"draft": manual.draft_from_result(p.result), "exact": exact and p is asked, "days_changed": p.changed, "orders_on_time": p.on_time,
                       "late_tons": p.late_tons, "total_tons": p.total_tons, "undoes": undone(p)} for p in best]})
    return {"choices": out}
