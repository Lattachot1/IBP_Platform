import { describe, expect, it } from 'vitest';

import { planResult } from '@/features/plans/testPlans';

import { samePlan, type Draft } from '../manualPlan';
import { cleaningChanges, runChanges } from './changes';
import { cleaningsOf, dayOfPlan, isFixed, lowestStock, nextCleaning, nowAndNext, waitingSpan } from './facts';
import { ruleLines, span } from './words';

const plan = (...runs: [string, number][]): Draft => ({ campaigns: runs.map(([grade, days]) => ({ grade, days })), cleanings: [], pair_plan: [] });
const said = (before: Draft, after: Draft) => runChanges(before, after).map((c) => `${c.kind} ${c.grade} ${c.kind === 'moved' ? c.by : c.kind === 'days' ? `${c.was} to ${c.days}` : c.days} from ${c.from}`);

describe('runChanges', () => {
  const before = plan(['BR150', 3], ['BR150B', 4], ['BR360B', 3], ['BR150', 2], ['BR150L', 5]);
  it('says which run paid for a longer one', () => {
    expect(said(before, plan(['BR150', 3], ['BR150B', 6], ['BR360B', 1], ['BR150', 2], ['BR150L', 5])))
      .toEqual(['days BR150B 4 to 6 from 3', 'days BR360B 3 to 1 from 9']);
  });
  it('says what moved along', () => {
    expect(said(before, plan(['BR150', 3], ['BR150B', 6], ['BR360B', 3], ['BR150', 2], ['BR150L', 3])))
      .toEqual(['days BR150B 4 to 6 from 3', 'moved BR360B 2 from 9', 'moved BR150 2 from 12', 'days BR150L 5 to 3 from 14']);
  });
  it('knows a new run and one that is gone', () => {
    expect(said(before, plan(['BR150', 3], ['BR150B', 4], ['BR150LGN', 3], ['BR150', 2], ['BR150L', 5])))
      .toEqual(['new BR150LGN 3 from 7', 'gone BR360B 3 from 7']);
  });
  it('takes the run that is near in time when a product comes twice', () => {
    expect(said(before, plan(['BR150B', 7], ['BR360B', 3], ['BR150', 2], ['BR150L', 5]))).toEqual(['days BR150B 4 to 7 from 0', 'gone BR150 3 from 0']);
  });
  it('knows a run that went to other days from one that is gone', () => {
    const [change, ...rest] = runChanges(before, plan(['BR150', 9], ['BR150B', 4], ['BR150', 4])).filter((c) => c.grade === 'BR150B');
    expect(rest).toEqual([]);
    expect(change).toMatchObject({ kind: 'moved', by: 6, from: 9 });
    expect(runChanges(plan(['BR150', 3], ['BR150B', 4], ['BR150', 3], ['BR360B', 5]), plan(['BR150', 3], ['BR360B', 5], ['BR150', 3], ['BR150B', 4])).filter((c) => c.kind === 'away' || c.kind === 'gone' || c.kind === 'new'))
      .toEqual([expect.objectContaining({ kind: 'away', grade: 'BR360B', wasFrom: 10, from: 3 }), expect.objectContaining({ kind: 'away', grade: 'BR150B', wasFrom: 3, from: 11, to: 14 })]);
  });
  it('is silent about a plan that is the same', () => expect(runChanges(before, before)).toEqual([]));
});

it('compares the cleanings pair by pair', () => {
  const at = (pair: 'RX1-2' | 'RX3-4', from: number) => ({ pair, from, to: from + 6, after: 20 });
  expect(cleaningChanges([at('RX1-2', 0), at('RX3-4', 22)], [at('RX1-2', 0), at('RX3-4', 24)])).toEqual([{ pair: 'RX3-4', from: 24, to: 30, was: 22 }]);
  expect(cleaningChanges([at('RX1-2', 0)], [])).toMatchObject([{ gone: true, from: 0 }]);
});

describe('facts of a plan', () => {
  const draft = plan(['BR150', 3], ['BR150B', 4]);
  const cleanings = [{ pair: 'RX1-2' as const, from: 0, to: 6, after: 54 }, { pair: 'RX3-4' as const, from: 22, to: 28, after: 22 }];
  it('finds the run of today and the one after it', () => {
    expect(nowAndNext(draft, 2)).toMatchObject({ now: { grade: 'BR150', from: 0, to: 2 }, next: { grade: 'BR150B', from: 3, to: 6 } });
    expect(nowAndNext(draft, 5)).toMatchObject({ now: { grade: 'BR150B' }, next: null });
  });
  it('gives the cleaning that is on, or else the next one', () => {
    expect(nextCleaning(cleanings, 3)?.pair).toBe('RX1-2');
    expect(nextCleaning(cleanings, 7)?.pair).toBe('RX3-4');
    expect(nextCleaning(cleanings, 40)).toBeNull();
  });
  it('reads cleanings, and the days before them, from the reactors', () => {
    const result = planResult();
    result.days.forEach((d, i) => { d.p1 = i < 2 ? 'prod' : i < 5 ? 'clean' : 'prod'; d.p2 = 'idle'; });
    const origin = { saved: null, request: { initial: { rx12_age: 50, rx34_age: 0 } } } as never;
    expect(cleaningsOf({ result, origin, rules: { cleaning_days: 3 } as never })).toEqual([{ pair: 'RX1-2', from: 2, to: 4, after: 52 }]);
  });
  it('knows today only inside the plan', () => {
    const result = planResult();
    expect(dayOfPlan(result, result.start_date)).toBe(0);
    expect(dayOfPlan(result, '2020-01-01')).toBeNull();
  });
  it('fixes the cleaning that follows VCR', () => {
    const result = planResult();
    result.days.forEach((d, i) => { d.main_grade = i < 4 ? 'VCR617' : 'BR150'; });
    const rules = { vcr_grades: ['VCR412', 'VCR617'] } as never;
    expect(isFixed({ pair: 'RX3-4', from: 4 }, result, rules)).toBe(true);
    expect(isFixed({ pair: 'RX1-2', from: 4 }, result, rules)).toBe(false);
    expect(isFixed({ pair: 'RX3-4', from: 6 }, result, rules)).toBe(false);
  });
  it('names the days orders wait and the day with the least stock', () => {
    const view = { waiting: [0, 0, 5, 9, 0, 2, 0], stock: [50, 20, 8, 30, 9, 40, 60] } as never;
    expect(waitingSpan(view)).toEqual({ from: 2, to: 5 });
    expect(waitingSpan({ waiting: [0, 0] } as never)).toBeNull();
    expect(lowestStock(view)).toEqual({ day: 2, tons: 8 });
    expect(lowestStock(view, 3)).toEqual({ day: 4, tons: 9 });
  });
});

it('tells one plan from another by its days, not by its objects', () => {
  const [a, b] = [planResult(), planResult()];
  expect(samePlan(a, b)).toBe(true);
  b.days[1].p1 = 'clean';
  expect(samePlan(a, b)).toBe(false);
});

it('writes dates the short way', () => {
  expect(span('2027-01-04', '2027-01-09')).toBe('4 to 9 Jan');
  expect(span('2026-12-28', '2027-01-03')).toBe('28 Dec to 3 Jan');
  expect(span('2027-01-10', '2027-01-10')).toBe('10 Jan');
});

describe('ruleLines', () => {
  const grades = [{ id: 'BR150', disp: 'BR150', slot: 1 }, { id: 'VCR412', disp: 'VCR-412', slot: 4 }, { id: 'BR150L', disp: 'BR150L', slot: 6 }];
  const conflict = (text: string) => ({ level: 'conflict' as const, text });
  it('says what may come instead of a change that is not allowed', () => {
    const result = planResult([], { checks: [conflict('BR150→VCR-412 on 14 Dec is not an allowed grade change'), conflict('BR150→VCR-412 falls on a weekend or holiday (14 Dec)')] });
    const rules = { transitions: [['BR150', 'BR150L'], ['BR150L', 'VCR412']] } as never;
    expect(ruleLines(result, rules, grades)).toEqual([
      { text: 'BR150 to VCR-412 on 14 Dec: not allowed', hints: ['After BR150 the plant can make BR150L', 'VCR-412 can only follow BR150L'] },
      { text: 'BR150 to VCR-412 on 14 Dec: not a working day', hints: ['The plant changes products only on working days'] },
    ]);
  });
  it('keeps the words of the plant rules it does not know', () => {
    const result = planResult([], { checks: [conflict('Something else'), { level: 'ok', text: 'fine' }] });
    expect(ruleLines(result, null, grades)).toEqual([{ text: 'Something else', hints: [] }]);
  });
});
