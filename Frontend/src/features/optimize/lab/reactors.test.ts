import { describe, expect, it } from 'vitest';

import { order, planResult } from '@/features/plans/testPlans';

import type { PairStatus } from '../types';
import { bandsOf, firstShare, reactorsOf, twoProducts } from './reactors';

/** BR150 for 4 days, then VCR412 for 6; the fifth day has 100 t of the first and 80 t of the second. */
const plan = planResult([order()]);
const withPairs = (rows: [PairStatus, PairStatus][]) => ({ ...plan, days: plan.days.map((day, i) => ({ ...day, p1: rows[i][0], p2: rows[i][1] })) });
const work: [PairStatus, PairStatus] = ['prod', 'prod'];
const result = withPairs([['prod', 'clean'], ['prod', 'clean'], ['clean', 'prod'], ['clean', 'prod'], work, work, work, work, work, ['idle', 'prod']]);

describe('reactors', () => {
  it('says which ones make a run, one after the other when they change over', () => {
    expect(reactorsOf(result, 0, 1)).toBe('RX1-2');
    expect(reactorsOf(result, 0, 3)).toBe('RX1-2, then RX3-4');
    expect(reactorsOf(result, 4, 8)).toBe('all 4 reactors');
    // days after the plan do not count
    expect(reactorsOf(result, 9, 99)).toBe('RX3-4');
  });

  it('shows what a pair makes without a break, and shares the day of a change', () => {
    const share = 100 / 180;
    expect(bandsOf(result, 'RX1-2')).toEqual([{ grade: 'BR150', from: 0, to: 2 }, { grade: 'BR150', from: 4, to: 4 + share }, { grade: 'VCR412', from: 4 + share, to: 9 }, { grade: null, from: 9, to: 10 }]);
    expect(bandsOf(result, 'RX3-4')).toEqual([{ grade: 'BR150', from: 2, to: 4 + share }, { grade: 'VCR412', from: 4 + share, to: 10 }]);
  });

  it('leaves room for a product with few tons', () => {
    expect(firstShare([{ grade: 'BR150', tons: 1 }, { grade: 'VCR412', tons: 199 }])).toBe(0.3);
    expect(firstShare([{ grade: 'BR150', tons: 199 }, { grade: 'VCR412', tons: 1 }])).toBe(0.7);
    expect(firstShare([{ grade: 'BR150', tons: 230 }])).toBeNull();
  });

  it('tells the tons of a day with two products', () => {
    expect(twoProducts(result, result.grades, 4)).toBe('14 Dec makes two products: 100 t of BR150, then 80 t of VCR-412');
    expect(twoProducts(result, result.grades, 3)).toBeNull();
    expect(twoProducts(result, result.grades, 99)).toBeNull();
  });
});
