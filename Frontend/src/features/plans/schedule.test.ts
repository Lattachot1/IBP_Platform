import { describe, expect, it } from 'vitest';

import { cleaningsOf, lostDays, runsOf, tonsWaiting } from './schedule';
import { order, planResult } from './testPlans';

describe('the schedule of a plan', () => {
  it('joins the days of a campaign and counts the changeover to the new grade', () => {
    expect(runsOf(planResult()).map(({ grade, start, days }) => [grade, start, days])).toEqual([['BR150', 0, 4], ['VCR412', 4, 6]]);
    expect(runsOf(planResult()).reduce((sum, run) => sum + run.tons, 0)).toBe(planResult().kpis.total_tons);
  });

  it('finds cleanings and the days that lose output', () => {
    const result = planResult();
    result.days[1].p2 = 'clean';
    result.days[2].p2 = 'clean';
    result.days[7] = { ...result.days[7], parts: [], p1: 'stop', p2: 'stop' };
    result.days[8] = { ...result.days[8], p1: 'stop' };                       // the other pair keeps running
    result.disruptions = { stopped_tons: 230, butadiene: { tons_per_ton: 1, short_tons: 40, first_short_day: '2026-12-19', days: [{ iso: '2026-12-19', arrived: 0, used: 190, level: 0, short_tons: 40 }] } };
    expect(cleaningsOf(result, 'p2')).toEqual([{ start: 1, days: 2 }]);
    expect(cleaningsOf(result, 'p1')).toEqual([]);
    expect(lostDays(result)).toEqual([{ start: 7, days: 1 }, { start: 9, days: 1 }]);
  });

  it('adds up what waits past its loading date', () => {
    const waiting = tonsWaiting(planResult([
      order({ due_date: '2026-12-12', ready_date: '2026-12-14', status: 'late', late_days: 2 }),
      order({ order_no: 'SO-2', open_tons: 30, due_date: '2026-12-01', ready_date: '2026-12-11', status: 'late', late_days: 10 }),   // due before the plan
      order({ order_no: 'SO-3', open_tons: 5, due_date: '2026-12-18', ready_date: null, status: 'not_covered' }),
      order({ order_no: 'SO-4', open_tons: 900, due_date: '2027-02-01', ready_date: null, status: 'after_horizon' }),
      order({ order_no: 'SO-5', open_tons: 70 }),
    ]));
    expect(waiting).toEqual([30, 0, 100, 100, 0, 0, 0, 0, 5, 5]);
  });
});
