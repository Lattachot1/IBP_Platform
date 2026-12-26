import { describe, expect, it } from 'vitest';

import { planResult } from '@/features/plans/testPlans';

import type { Draft } from '../manualPlan';
import { changesOf, dragRun, reactorDays } from './board';

const draft: Draft = {
  campaigns: [{ grade: 'BR150', days: 6 }, { grade: 'VCR412', days: 4 }, { grade: 'BR150L', days: 6 }],
  cleanings: [], pair_plan: [{ campaign: 0, offset: 5, pair: 'RX1-2' }],
};
const runs = (d: Draft) => d.campaigns.map((c) => `${c.grade} ${c.days}`).join(', ');

describe('dragRun', () => {
  it('slides a run a few days: the one before it gives them', () => {
    const { draft: next, index } = dragRun(draft, 1, -2, 'VCR412');
    expect(runs(next)).toBe('BR150 4, VCR412 4, BR150L 8');
    expect(index).toBe(1);
    expect(next.pair_plan[0].offset).toBe(3);
  });
  it('changes places past the middle of a neighbour', () => {
    const { draft: next, index } = dragRun(draft, 1, 6, 'VCR412');
    expect(runs(next)).toBe('BR150 6, BR150L 6, VCR412 4');
    expect(index).toBe(2);
  });
  it('takes the product of the row it is over', () => {
    expect(runs(dragRun(draft, 1, 0, 'BR360B').draft)).toBe('BR150 6, BR360B 4, BR150L 6');
  });
  it('keeps the first run at the start of the plan', () => {
    expect(runs(dragRun(draft, 0, 2, 'BR150').draft)).toBe(runs(draft));
  });
});

it('counts the days a pair is used since its cleaning', () => {
  const result = planResult();
  result.days.forEach((d, i) => { d.p1 = i < 3 ? 'prod' : i < 6 ? 'clean' : i < 8 ? 'idle' : 'prod'; });
  const days = reactorDays(result, 'RX1-2', 50, 3);
  expect(days.map((d) => d.to)).toEqual([51, 52, 53, 53, 53, 0, 0, 0, 1, 2]);
  expect(days[3]).toMatchObject({ status: 'clean', from: 53, grade: null });
  expect(days[9].grade).toBe('VCR412');
});

it('knows which changes the plant allows', () => {
  const rules = { transitions: [['BR150', 'VCR412']] } as never;
  expect(changesOf(draft, rules).map((c) => [c.day, c.allowed])).toEqual([[6, true], [10, false]]);
});
