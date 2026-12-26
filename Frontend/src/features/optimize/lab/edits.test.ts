import { describe, expect, it } from 'vitest';

import type { Draft } from '../manualPlan';
import type { PlantRules } from '../types';
import { afterVcrChoice, daysChoice, lengthChoice, mostDays, moveChoice, productChoice, slideRun, withDays } from './edits';

const rules = {
  min_run_days: { BR150: 2, BR150B: 4, BR360B: 1, BR150L: 5, VCR412: 2, VCR617: 2 },
  transitions: [['BR150', 'VCR412'], ['VCR412', 'VCR617'], ['VCR412', 'BR150'], ['VCR617', 'BR150']],
  vcr_grades: ['VCR412', 'VCR617'],
} as unknown as PlantRules;

const plan = (...runs: [string, number][]): Draft => ({ campaigns: runs.map(([grade, days]) => ({ grade, days })), cleanings: [], pair_plan: [] });
const runs = (campaigns: Draft['campaigns']) => campaigns.map((c) => `${c.grade} ${c.days}`).join(', ');

describe('a new length for a run', () => {
  const before = plan(['BR150', 3], ['BR150B', 4], ['BR360B', 3], ['BR150', 4], ['BR150L', 6]);
  const longer = (index: number, days: number) => runs(withDays(before, index, days, rules).campaigns);

  it('takes the days from the runs after it that can spare them, the nearest first', () => {
    expect(longer(1, 5)).toBe('BR150 3, BR150B 5, BR360B 2, BR150 4, BR150L 6');
    expect(longer(1, 8)).toBe('BR150 3, BR150B 8, BR360B 1, BR150 2, BR150L 6');
    // BR150B has no day to spare, so the run after it pays
    expect(longer(0, 4)).toBe('BR150 4, BR150B 4, BR360B 2, BR150 4, BR150L 6');
  });
  it('lets the end of the plan cut the last run when nothing else is left', () => {
    expect(longer(1, 10)).toBe('BR150 3, BR150B 10, BR360B 1, BR150 2, BR150L 4');
    expect(mostDays(before, 1, rules)).toBe(14);
    expect(longer(1, 30)).toBe('BR150 3, BR150B 14, BR360B 1, BR150 2');
  });
  it('lets the next run start earlier when it gets shorter', () => {
    expect(longer(2, 1)).toBe('BR150 3, BR150B 4, BR360B 1, BR150 6, BR150L 6');
  });
  it('moves the first day of the last run', () => {
    expect(longer(4, 7)).toBe('BR150 3, BR150B 4, BR360B 3, BR150 3, BR150L 7');
    expect(lengthChoice(before, 4, 7, rules).keep).toMatchObject({ grade: 'BR150L', first: 13, last: 19 });
  });
  it('asks for a plan with this run on these days, or a few days around them', () => {
    expect(lengthChoice(before, 1, 6, rules)).toEqual({
      campaigns: withDays(before, 1, 6, rules).campaigns, keep: { grade: 'BR150B', first: 3, last: 8, slide: 5 },
    });
  });
});

describe('days that are over', () => {
  const before = plan(['BR150', 3], ['BR150B', 4], ['BR360B', 3], ['BR150', 4]);
  it('keep a run that has started where it is', () => {
    expect(slideRun(before, 1, 3, 5)).toEqual({ draft: before, index: 1 });
  });
  it('let no other run go before today', () => {
    const { draft, index } = slideRun(before, 3, -9, 5);
    expect(draft.campaigns.slice(0, 1)).toEqual(before.campaigns.slice(0, 1));
    expect(index).toBeGreaterThan(1);
  });
  it('are left out when a running product is replaced', () => {
    expect(productChoice(before, 1, 'BR360B', 5)).toEqual({
      campaigns: plan(['BR150', 3], ['BR150B', 2], ['BR360B', 5], ['BR150', 4]).campaigns, keep: { grade: 'BR360B', first: 5, last: 6, earlier: true, later: true },
    });
  });
});

it('takes a run out and puts it in on another day', () => {
  const before = plan(['BR150', 3], ['BR150B', 4], ['BR360B', 3], ['BR150', 4]);
  expect(runs(moveChoice(before, 2, 3).campaigns!)).toBe('BR150 3, BR360B 3, BR150B 4, BR150 4');
  // its neighbours are the same product: they close up around it
  expect(runs(moveChoice(before, 1, 8).campaigns!)).toBe('BR150 3, BR360B 3, BR150 2, BR150B 4, BR150 2');
  expect(moveChoice(before, 1, 8).keep).toEqual({ grade: 'BR150B', first: 8, last: 11 });
});

it('makes a product on some days, whatever was planned there', () => {
  const { campaigns, keep } = daysChoice(plan(['BR150', 5], ['BR150B', 5]), 3, 6, 'BR360B');
  expect(runs(campaigns!)).toBe('BR150 3, BR360B 4, BR150B 3');
  expect(keep).toEqual({ grade: 'BR360B', first: 3, last: 6, earlier: true, later: true });
});

it('ends the VCR products the day before their cleaning', () => {
  const { campaigns, keep } = afterVcrChoice(plan(['BR150', 3], ['VCR412', 2], ['VCR617', 7], ['BR150', 4], ['BR150L', 6]), 2, 14, rules);
  expect(runs(campaigns!)).toBe('BR150 3, VCR412 2, VCR617 9, BR150 2, BR150L 6');
  // not VCR-412 again: the cleaning is on these days
  expect(keep).toEqual({ grade: 'VCR617', first: 5, last: 13, then: ['BR150'] });
});
