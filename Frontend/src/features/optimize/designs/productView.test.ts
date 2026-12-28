import { describe, expect, it } from 'vitest';

import { order, planResult } from '@/features/plans/testPlans';

import type { Draft } from '../manualPlan';
import { lengthLimits, mostUrgent, newRunDays, paintDays, productView, setLength } from './productView';
import { effectOf } from './useOptionEffects';

const draft: Draft = { campaigns: [{ grade: 'BR150', days: 4 }, { grade: 'VCR412', days: 6 }], cleanings: [], pair_plan: [{ campaign: 0, offset: 0, pair: 'RX1-2' }, { campaign: 1, offset: 2, pair: 'RX3-4' }] };
const runs = (d: Draft) => d.campaigns.map((c) => `${c.grade} ${c.days}`).join(', ');

describe('productView', () => {
  const result = planResult([
    order({ due_date: '2026-12-12', ready_date: '2026-12-14', late_days: 2, status: 'late' }),
    order({ order_no: 'SO-2', due_date: '2026-12-12', open_tons: 30 }),
    order({ order_no: 'SO-3', material_no: '990501', open_tons: 40 }),
  ]);

  it('counts only the orders and output of the product', () => {
    const view = productView(result, 'BR150');
    expect(view.orders).toHaveLength(2);
    expect(view.onTime).toBe(1);
    expect(view.lateTons).toBe(100);
    expect(view.made.slice(0, 6)).toEqual([230, 230, 230, 230, 100, 0]);
    expect(view.due[2]).toMatchObject({ onTime: 30, late: 100 });
    expect(view.waiting.slice(0, 6)).toEqual([0, 0, 100, 100, 0, 0]);
  });

  it('shows no stock below zero, and adds the shipped tons back to what was available', () => {
    const [product] = result.planning!.products;
    const stock = [50, 20, -10, 90, 90, 90, 90, 90, 90, 90];
    const shipped = [0, 30, 30, 0, 0, 0, 0, 0, 0, 0];
    const view = productView({ ...result, planning: { ...result.planning!, products: [{ ...product, stock, shipped }] } }, 'BR150');
    expect(view.stock.slice(0, 4)).toEqual([50, 20, 0, 90]);
    expect(view.needed.slice(0, 4)).toEqual([0, 30, 60, 60]);
    expect(view.available.slice(0, 4)).toEqual([50, 50, 50, 150]);
  });

  it('counts every product together', () => {
    const every = productView(planResult([
      order({ due_date: '2026-12-12', ready_date: '2026-12-14', late_days: 2, status: 'late' }),
      order({ order_no: 'SO-3', material_no: '990501', due_date: '2026-12-12', open_tons: 40 }),
    ]), null);
    expect(every.orders).toHaveLength(2);
    expect(every.lateTons).toBe(100);
    expect(every.made.slice(3, 6)).toEqual([230, 180, 230]);
    expect(every.due[2]).toMatchObject({ onTime: 40, late: 100 });
  });

  it('starts with the product that has the most late tons', () => {
    expect(mostUrgent(result, ['VCR412', 'BR150'])).toBe('BR150');
  });
});

describe('edits', () => {
  it('paints days, whichever end comes first, and keeps the length of the plan', () => {
    expect(runs(paintDays(draft, 6, 5, 'BR360B'))).toBe('BR150 4, VCR412 1, BR360B 2, VCR412 3');
    expect(runs(paintDays(draft, 3, 99, 'BR150'))).toBe('BR150 10');
  });

  it('keeps the reactor pairs on their days', () => {
    const painted = paintDays(draft, 0, 1, 'BR360B');
    expect(runs(painted)).toBe('BR360B 2, BR150 2, VCR412 6');
    expect(painted.pair_plan).toEqual([{ campaign: 0, offset: 0, pair: 'RX1-2' }, { campaign: 2, offset: 2, pair: 'RX3-4' }]);
  });

  it('gives the last run its days from the one before it', () => {
    expect(runs(setLength(draft, 1, 8))).toBe('BR150 2, VCR412 8');
    expect(runs(setLength(draft, 0, 5))).toBe('BR150 5, VCR412 5');
    expect(lengthLimits(draft, 1)).toEqual({ from: 1, to: 9 });
  });

  it('makes a new VCR run long enough for the rule on all four reactors', () => {
    const rules = { min_run_days: { VCR412: 2, BR150: 2 }, vcr_grades: ['VCR412'], vcr_min_days: 8 } as never;
    expect(newRunDays(rules, 'VCR412')).toBe(8);
    expect(newRunDays(rules, 'BR150')).toBe(2);
  });
});

describe('effectOf', () => {
  const now = { onTime: 10, lateTons: 100, conflicts: ['old'] };
  it('compares with the plan as it is', () => {
    expect(effectOf(now, { onTime: 12, lateTons: 60, conflicts: ['old'] })).toEqual({ onTime: 2, lateTons: -40, breaks: null });
  });
  it('names the rule that would be broken, not the one that already is', () => {
    expect(effectOf(now, { ...now, conflicts: ['old', 'new'] }).breaks).toBe('new');
  });
});
