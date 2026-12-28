import { describe, expect, it } from 'vitest';

import type { HeldRun } from '@/features/plans/api';
import { planResult } from '@/features/plans/testPlans';

import type { Campaign } from '../../manualPlan';
import { followed, heldIn, hold, isForCleaning, isKept, setWords, undoneWords } from './held';

const plan = (...runs: [string, number][]): Campaign[] => runs.map(([grade, days]) => ({ grade, days }));
const now = plan(['BR150', 7], ['BR150B', 5], ['BR150', 9], ['BR150B', 4]);
const set = (first: number, last: number, more: Partial<HeldRun>): HeldRun => ({ grade: 'BR150B', first, last, ...more });

// the same cases as in Backend/tests/test_repair.py: the page and the search have to agree
describe('what the planner has set', () => {
  it.each([
    ['at least 5 days', set(7, 11, { least: true }), true],
    ['at least 6 days', set(7, 12, { least: true }), false],
    ['at most 5 days', set(7, 11, { most: true }), true],
    ['at most 4 days', set(7, 10, { most: true }), false],
    ['its first day', set(7, 7, { start: true }), true],
    ['another first day', set(8, 8, { start: true }), false],
    ['days in the run', set(8, 10, { there: true }), true],
    ['days that are more than the run', set(8, 13, { there: true }), false],
    ['a product that is not made', { ...set(7, 11, { least: true }), grade: 'VCR412' }, false],
  ])('%s', (_, run, kept) => expect(isKept(now, run)).toBe(kept));

  it('goes with its run when that moves', () => {
    expect(followed(plan(['BR150', 9], ['BR150B', 6], ['BR150', 10]), set(7, 11, { least: true }))).toMatchObject({ first: 9, last: 13, least: true });
  });

  it('belongs to one plan, so that an undo brings back what was set there', () => {
    const request = {} as Parameters<typeof hold>[0];
    const run = set(7, 11, { least: true });
    hold(request, now, [run]);
    expect(heldIn(request, plan(['BR150', 7], ['BR150B', 5], ['BR150', 9], ['BR150B', 4]))).toEqual([run]);
    expect(heldIn(request, plan(['BR150', 25]))).toEqual([]);
    expect(heldIn(undefined, now)).toEqual([]);
  });
});

describe('in words', () => {
  const result = planResult([], {}, [{ grade: 'BR150', days: 20 }]);
  const grades = [{ id: 'BR150B', disp: 'BR150B', slot: 2 }];
  it('says what was set', () => {
    expect(setWords(result, set(7, 11, { start: true, least: true }))).toBe('a start on 17 Dec and at least 5 days');
    expect(setWords(result, set(7, 11, { least: true, most: true }))).toBe('5 days');
    expect(setWords(result, set(7, 11, { there: true }))).toBe('the days 17 to 21 Dec');
    // the run before a cleaning that was moved: nobody has set its days
    expect(isForCleaning(set(7, 11, { start: true, least: true, most: true }))).toBe(true);
    expect(isForCleaning(set(7, 11, { start: true, least: true }))).toBe(false);
  });
  it('says what a change would take back', () => {
    expect(undoneWords(result, plan(['BR150', 7], ['BR150B', 3], ['BR150', 10]), set(7, 11, { least: true }), grades)).toBe('BR150B runs 3 days, you had set 5');
    expect(undoneWords(result, plan(['BR150', 8], ['BR150B', 5], ['BR150', 7]), set(7, 11, { start: true, least: true }), grades)).toBe('BR150B starts on 18 Dec, you had set 17 Dec');
    expect(undoneWords(result, plan(['BR150', 20]), set(7, 11, { least: true }), grades)).toBe('BR150B is gone, which you had set');
  });
});
