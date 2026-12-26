import { describe, expect, it } from 'vitest';

import { order, planResult } from '@/features/plans/testPlans';

import { draftFromResult } from '../manualPlan';
import { agesOf, campaignTons, fitDay, LABEL_W, niceTop, ordersByDueDay, overdueByDay, runsOf } from './timeline';

describe('runsOf', () => {
  it('joins neighbouring days with the same value', () => {
    expect(runsOf(['a', 'a', 'b', 'a'])).toEqual([
      { value: 'a', from: 0, days: 2 }, { value: 'b', from: 2, days: 1 }, { value: 'a', from: 3, days: 1 },
    ]);
  });
});

describe('fitDay', () => {
  it('shows the whole plan, down to the narrowest day that can be read', () => {
    expect(fitDay(LABEL_W + 1000, 50)).toBe(20);
    expect(fitDay(LABEL_W + 1000, 190)).toBe(10);
  });
});

describe('agesOf', () => {
  it('counts production days and starts again after a full cleaning', () => {
    const status = [...Array(2).fill('prod'), 'idle', ...Array(3).fill('clean'), 'prod'];
    expect(agesOf(status, 50, 3)).toEqual([50, 51, 52, 52, 52, 52, 0, 1]);
  });

  it('keeps the age while a cleaning runs past the end of the plan', () => {
    expect(agesOf(['prod', 'clean', 'clean'], 10, 3)).toEqual([10, 11, 11, 11]);
  });

  it('counts two cleanings in a row as two', () => {
    expect(agesOf(Array(4).fill('clean'), 10, 2)).toEqual([10, 10, 0, 0, 0]);
  });
});

describe('campaignTons', () => {
  it('counts the outgoing tons of the changeover day for the campaign that ends', () => {
    const plan = planResult();                          // 4 days BR150, changeover 100 + 80, then VCR412
    expect(campaignTons(draftFromResult(plan), plan)).toEqual([4 * 230 + 100, 80 + 5 * 230]);
  });
});

describe('orders on the time axis', () => {
  const orders = [
    order({ order_no: 'A', due_date: '2026-12-08', ready_date: '2026-12-12', late_days: 4, status: 'late', open_tons: 10 }),
    order({ order_no: 'B', due_date: '2026-12-13', ready_date: '2026-12-13', open_tons: 20 }),
    order({ order_no: 'C', due_date: '2026-12-13', ready_date: '2026-12-15', late_days: 2, status: 'late', open_tons: 30 }),
    order({ order_no: 'D', due_date: '2026-12-17', ready_date: null, late_days: null, status: 'not_covered', open_tons: 40 }),
    order({ order_no: 'E', due_date: '2027-01-20', ready_date: null, late_days: null, status: 'after_horizon', in_horizon: false }),
  ];
  const plan = planResult(orders);                      // 10 to 19 Dec

  it('puts every order on its due day, overdue ones on the first', () => {
    const due = ordersByDueDay(plan);
    expect(due.map((d) => d.orders.map((o) => o.order_no).join(''))).toEqual(['A', '', '', 'BC', '', '', '', 'D', '', '']);
    expect([due[3].onTime, due[3].late]).toEqual([20, 30]);
  });

  it('adds up what is overdue on each day until it is ready', () => {
    expect(overdueByDay(plan)).toEqual([10, 10, 0, 30, 30, 0, 0, 40, 40, 40]);
    expect(overdueByDay(plan, (o) => o.order_no === 'C')).toEqual([0, 0, 0, 30, 30, 0, 0, 0, 0, 0]);
  });
});

describe('niceTop', () => {
  it.each([[0, 1], [7, 8], [180, 200], [230, 250], [520, 600], [1204, 1500], [9001, 10000]])('%d -> %d', (value, top) => {
    expect(niceTop(value)).toBe(top);
  });
});
