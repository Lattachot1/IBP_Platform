import { expect, it } from 'vitest';

import type { ReadyPlan } from '@/features/plans/api';

import { worthALook } from './FixIt';

const ready = (orders_on_time: number, days_changed: number, late_tons = 0): ReadyPlan => ({
  draft: { campaigns: [{ grade: 'BR150', days: orders_on_time }, { grade: 'VCR412', days: days_changed }], cleanings: [], pair_plan: [] },
  exact: false, days_changed, orders_on_time, late_tons, total_tons: 0,
});
const shown = (plans: ReadyPlan[]) => worthALook(plans).map((p) => [p.orders_on_time, p.days_changed]);

it('offers the best plan for the orders, then only plans that change less', () => {
  expect(shown([ready(150, 9), ready(158, 12), ready(149, 10), ready(140, 3)])).toEqual([[158, 12], [150, 9], [140, 3]]);
});
it('never offers the plan that was there before: that would be an undo', () => {
  expect(shown([ready(164, 0), ready(158, 12)])).toEqual([[158, 12]]);
});
it('shows three at most, among them the best and the one with the fewest changes', () => {
  expect(shown([ready(160, 9), ready(159, 8), ready(158, 7), ready(157, 6), ready(156, 5)])).toEqual([[160, 9], [158, 7], [156, 5]]);
});
it('counts the same plan once', () => expect(shown([ready(158, 12), ready(158, 12)])).toEqual([[158, 12]]));
