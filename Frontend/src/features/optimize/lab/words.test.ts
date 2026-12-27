import { describe, expect, it } from 'vitest';

import { planResult } from '@/features/plans/testPlans';

import type { Draft } from '../manualPlan';
import type { PlantRules } from '../types';
import { differences, needsOf, ruleLine } from './words';

const grades = [
  { id: 'BR150', disp: 'BR150', slot: 1 }, { id: 'BR150L', disp: 'BR150L', slot: 6 },
  { id: 'VCR412', disp: 'VCR-412', slot: 4 }, { id: 'VCR617', disp: 'VCR-617', slot: 5 },
];
const rules = {
  min_run_days: { BR150: 2, BR150L: 5, VCR412: 2 },
  transitions: [['BR150', 'BR150L'], ['BR150L', 'BR150'], ['BR150', 'VCR412'], ['VCR412', 'VCR617'], ['VCR617', 'BR150']],
} as unknown as PlantRules;

// the sentences of Backend/optimization/manual.py
it.each([
  ['BR150L→VCR-412 on 14 Dec is not an allowed grade change', 'BR150L to VCR-412 on 14 Dec: not allowed'],
  ['BR150→BR150L falls on a weekend or holiday (10 Jan)', 'BR150 to BR150L on 10 Jan: not a working day'],
  ['BR150L runs only 3 days from 12 Jan; its shortest run is 5 days', 'BR150L from 12 Jan: 3 days, needs 5 days'],
  ['The VCR campaign from 23 Dec runs only 7 days; VCR-412 and VCR-617 need at least 8 days together', 'VCR from 23 Dec: 7 days, needs 8 days'],
  ['The VCR campaign ends on a weekend or holiday (2 Jan); the change back to BR150 needs a working day', 'VCR ends on 2 Jan: not a working day'],
  ['The plan must start with BR150 for 2 more days: that campaign has not reached its shortest run', 'BR150 has to run 2 more days first'],
  ['RX3-4 must start cleaning on 4 Jan, the first BR day after VCR', 'RX3-4 has to be cleaned from 4 Jan'],
  ['RX1-2 is being cleaned during the VCR campaign (24 Dec); VCR needs all four reactors', 'RX1-2 is cleaned on 24 Dec while VCR runs'],
  ['Both reactor pairs are being cleaned on 4 Jan; only one can be cleaned at a time', 'Both reactor pairs are cleaned on 4 Jan'],
  ['RX1-2 has two cleanings that overlap on 5 Jan', 'Two cleanings of RX1-2 overlap on 5 Jan'],
  ['RX1-2 passes 60 production days without a cleaning on 20 Jan', 'RX1-2 works more than 60 days from 20 Jan'],
  ['RX3-4 has run 18 days since its cleaning when VCR starts (23 Dec); the most allowed is 15, so clean it earlier', 'RX3-4 has worked 18 days when VCR starts, at most 15'],
  ['RX1-2 age after VCR production is 51 days on 31 Dec; it must stay under 50', 'RX1-2 has worked 51 days after VCR, at most 49'],
  ['RX1-2 age after VCR production is 48 days on 31 Jan, with 2 days of VCR still to come after the plan; it must stay under 50', 'RX1-2 has worked 48 days after VCR, at most 49'],
])('shortens "%s"', (check, short) => expect(ruleLine(check, rules, grades).text).toBe(short));

it('says what a product needs in general', () => {
  expect(needsOf('BR150', rules, grades)).toBe('BR150 runs at least 2 days, after BR150L or VCR-617, and before BR150L or VCR-412.');
  expect(needsOf('BR150', null, grades)).toBe('');
});

describe('differences between two plans', () => {
  const plan = (campaigns: [string, number][], cleanings: Draft['cleanings'] = []): Draft => ({ campaigns: campaigns.map(([grade, days]) => ({ grade, days })), cleanings, pair_plan: [] });
  const result = planResult([], {}, [{ grade: 'BR150', days: 20 }]);
  it('names what is gone first, and says how many lines that are', () => {
    const { plan: lines, gone } = differences(result, plan([['BR150', 4], ['VCR412', 8], ['BR150', 8]]), plan([['BR150', 4], ['BR150L', 6], ['BR150', 10]]), grades);
    expect(gone).toBe(1);
    expect(lines).toEqual(['VCR-412 of 14 to 21 Dec is gone', 'BR150L added: 14 to 19 Dec, 6 days', 'BR150 runs 10 days, was 8: 20 to 29 Dec']);
  });
  it('says that a run went to other days, and from where', () => {
    const { plan: lines, gone } = differences(result, plan([['BR150', 3], ['VCR412', 8], ['BR150', 3], ['BR150L', 6]]), plan([['BR150', 3], ['BR150L', 6], ['BR150', 3], ['VCR412', 8]]), grades);
    expect(gone).toBe(0);
    expect(lines).toContain('VCR-412 moved to 22 to 29 Dec, was 13 to 20 Dec');
  });
  it('tells where a cleaning went', () => {
    const runs: [string, number][] = [['BR150', 20]];
    expect(differences(result, plan(runs, [{ pair: 'RX1-2', start: 3 }]), plan(runs, [{ pair: 'RX1-2', start: 5 }]), grades).plan).toEqual(['Cleaning of RX1-2 15 to 21 Dec, was from 13 Dec']);
    expect(differences(result, plan(runs, [{ pair: 'RX1-2', start: 3 }]), plan(runs), grades)).toEqual({ plan: ['No cleaning of RX1-2 on 13 to 19 Dec any more'], gone: 1 });
  });
  it('is silent about plans that are the same', () => {
    expect(differences(result, plan([['BR150', 20]]), plan([['BR150', 20]]), grades)).toEqual({ plan: [], gone: 0 });
  });
});
