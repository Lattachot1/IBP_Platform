"""Hand edits where the evaluator places the cleanings (`arrange_reactors`).

The planner only moves campaigns: the cleanings and the running pair follow,
staying where they are as long as the reactor rules allow it.
"""

import pytest

from optimization import manual
from optimization.engine import _load_config
from optimization.schemas import EvaluateRequest

CLEANING_DAYS = int(_load_config()["reactor"]["cleaning_days"])
MONDAY = "2027-01-04"
STATUS = {"RX1-2": "p1", "RX3-4": "p2"}


def check(*runs, rx12_age=10, rx34_age=40, **extra):
    """The plan of these campaigns ("BR150", 7), ... checked against every rule."""
    body = EvaluateRequest(
        start_date=MONDAY, horizon_days=sum(days for _, days in runs),
        initial={"grade": runs[0][0], "remain_days": 0, "rx12_age": rx12_age, "rx34_age": rx34_age},
        campaigns=[{"grade": grade, "days": days} for grade, days in runs], **extra)
    return manual.evaluate(body.model_dump(mode="json"))


def cleaning_days(result, pair):
    return [d for d, day in enumerate(result["days"]) if day[STATUS[pair]] == "clean"]


def conflicts(result):
    return [c["text"] for c in result["checks"] if c["level"] == "conflict"]


def test_cleaning_follows_the_vcr_campaign():
    # RX3-4 is cleaned right after VCR: a VCR campaign two days longer takes the cleaning along
    now = check(("BR150", 7), ("VCR412", 9), ("BR150", 14), arrange_reactors=True, rx34_age=10)
    longer = check(("BR150", 7), ("VCR412", 11), ("BR150", 12), arrange_reactors=True, rx34_age=10,
                   cleanings=[{"pair": "RX3-4", "start": 16}])
    assert cleaning_days(now, "RX3-4")[0] == 16
    assert cleaning_days(longer, "RX3-4")[0] == 18
    assert conflicts(now) == conflicts(longer) == []


def test_given_cleanings_stay_where_the_rules_allow_it():
    runs = [("BR150", 40)]
    calm = check(*runs, arrange_reactors=True, rx12_age=40, rx34_age=40)
    assert conflicts(calm) == []
    pair = next(p for p in STATUS if cleaning_days(calm, p))
    start = cleaning_days(calm, pair)[0]
    for wanted in (start + 2, start + 4):
        kept = check(*runs, arrange_reactors=True, rx12_age=40, rx34_age=40, cleanings=[{"pair": pair, "start": wanted}])
        assert cleaning_days(kept, pair) == list(range(wanted, wanted + CLEANING_DAYS))
        assert conflicts(kept) == []


def test_a_cleaning_moved_too_far_goes_to_the_nearest_allowed_days():
    # RX3-4 is too old for VCR, so it is cleaned before it. Dragged into the VCR campaign
    # (days 21 to 29, all four reactors run), the cleaning ends on the last day before it.
    moved = check(("BR150", 21), ("VCR412", 9), ("BR150", 12), arrange_reactors=True, rx34_age=40,
                  cleanings=[{"pair": "RX3-4", "start": 17}, {"pair": "RX3-4", "start": 30}])
    assert conflicts(moved) == []
    assert cleaning_days(moved, "RX3-4") == [*range(21 - CLEANING_DAYS, 21), *range(30, 30 + CLEANING_DAYS)]


def test_sequence_without_a_reactor_plan_keeps_the_given_one_and_says_why():
    # VCR starts on day 4 with RX3-4 too old for it, and no cleaning fits before.
    runs = [("BR150", 3), ("VCR412", 9), ("BR150", 18)]
    given = {"rx34_age": 55, "cleanings": [{"pair": "RX3-4", "start": 12}]}
    arranged, by_hand = check(*runs, arrange_reactors=True, **given), check(*runs, **given)
    assert cleaning_days(arranged, "RX3-4") == list(range(12, 12 + CLEANING_DAYS))
    assert conflicts(arranged) == conflicts(by_hand)
    assert any("RX3-4 has run 55 days since its cleaning when VCR starts" in text for text in conflicts(arranged))


def test_without_the_option_nothing_moves():
    by_hand = check(("BR150", 7), ("VCR412", 11), ("BR150", 12), rx34_age=10, cleanings=[{"pair": "RX3-4", "start": 16}])
    assert cleaning_days(by_hand, "RX3-4")[0] == 16
    assert conflicts(by_hand)


@pytest.mark.parametrize("pair,other", [("RX1-2", "RX3-4"), ("RX3-4", "RX1-2")])
def test_the_other_pair_runs_while_one_is_stopped(pair, other):
    result = check(("BR150", 20), arrange_reactors=True, rx12_age=20, rx34_age=20, use_planning_data=True,
                   changes={"plant_stops": [{"start": "2027-01-11", "days": 4, "pair": pair}]})
    assert [result["days"][d][STATUS[other]] for d in range(7, 11)] == ["prod"] * 4
    assert conflicts(result) == []


def test_the_arranged_plan_survives_a_round_trip():
    # What the page does after every drag: take the cleanings and pairs from the
    # answer, and check them again as a plan set by hand.
    arranged = check(("BR150", 7), ("VCR412", 9), ("BR150", 30), arrange_reactors=True, rx34_age=10)
    draft = manual.draft_from_result(arranged)
    again = check(*[(c["grade"], c["days"]) for c in draft["campaigns"]], rx34_age=10,
                  cleanings=draft["cleanings"], pair_plan=draft["pair_plan"])
    assert [(d["p1"], d["p2"]) for d in again["days"]] == [(d["p1"], d["p2"]) for d in arranged["days"]]
    assert conflicts(again) == []
