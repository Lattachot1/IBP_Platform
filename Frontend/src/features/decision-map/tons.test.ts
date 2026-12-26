import { describe, expect, it } from 'vitest';

import { figuresOf } from '@/features/plans/figures';
import { economics, order, planResult } from '@/features/plans/testPlans';
import { scenarioKey } from '@/features/scenarios/scenario';
import { supplyFor } from '@/features/scenarios/supply';

import { factorsOf, rankFactors } from './factors';
import { flowOf, tonsByGroup, totalOf } from './tons';

const late = { ready_date: '2026-12-26', late_days: 6, status: 'late' as const };

describe('where the tons go', () => {
  const result = planResult([
    order(), order({ order_no: 'SO-2', open_tons: 60, ...late }), order({ order_no: 'SO-3', material_no: '990501', open_tons: 40 }),
    order({ order_no: 'SO-4', material_no: '990501', ready_date: null, late_days: null, status: 'not_covered', open_tons: 70 }),
    order({ order_no: 'SO-5', due_date: '2027-02-01', in_horizon: false, status: 'after_horizon' }),
  ]);
  result.planning!.products[0].qc_release = [0, 30, 0, 0, 0, 0, 0, 0, 0, 0];
  result.planning!.forecast = [{ group: 'VCR412', month: '2026-12', source: 'engine', forecast: 500, ordered: 0, not_yet_ordered: 500, share_in_horizon: 1, to_produce: 500, deadline: '2026-12-31', short_tons: 120 }];
  const rows = tonsByGroup(result);

  it('accounts for every ton of a product', () => {
    expect(rows).toEqual([
      { group: 'BR150', from: { stock: 50, qc: 30, production: 1020 }, to: { onTime: 100, late: 60, expected: 0, after: 940 }, tons: 1100 },
      { group: 'VCR412', from: { stock: 50, qc: 0, production: 1230 }, to: { onTime: 40, late: 0, expected: 380, after: 860 }, tons: 1280 },
    ]);
    const all = totalOf(rows);
    expect(all.tons).toBe(2380);
    expect(Object.values(all.from).reduce((a, b) => a + b)).toBe(2380);
    expect(Object.values(all.to).reduce((a, b) => a + b)).toBe(2380);
    expect(tonsByGroup(planResult([], { planning: undefined }))).toEqual([]);
  });

  it('draws them to one scale, without bands that cross inside a box', () => {
    const { columns, bands } = flowOf(rows, 300, 20);
    const [sources, groups, targets] = columns;
    expect([sources, groups, targets].map((boxes) => boxes.map((box) => box.id))).toEqual([['stock', 'qc', 'production'], ['BR150', 'VCR412'], ['onTime', 'late', 'expected', 'after']]);
    const scale = groups[0].height / groups[0].tons;
    for (const boxes of columns) {
      expect(boxes[0].y).toBe(0);
      expect(boxes[boxes.length - 1].y + boxes[boxes.length - 1].height).toBeCloseTo(300, 6);
      boxes.forEach((box, i) => {
        expect(box.height / box.tons).toBeCloseTo(scale, 9);
        if (i) expect(box.y - boxes[i - 1].y - boxes[i - 1].height).toBeGreaterThanOrEqual(20 - 1e-6);
      });
    }
    for (const boxes of [groups, targets]) {
      for (const box of boxes) {                                             // the bands that arrive fill the box
        const arriving = bands.filter((band) => band.to === box.id).sort((a, b) => a.y1 - b.y1);
        expect(arriving[0].y1).toBeCloseTo(box.y, 6);
        arriving.slice(1).forEach((band, i) => expect(band.y1).toBeCloseTo(arriving[i].y1 + arriving[i].height, 6));
        expect(arriving.reduce((sum, band) => sum + band.tons, 0)).toBeCloseTo(box.tons, 6);
      }
    }
    expect(bands.find((band) => band.id === 'BR150-late')).toMatchObject({ group: 'BR150', tons: 60 });
    expect(bands.some((band) => band.id === 'VCR412-late')).toBe(false);
  });

  it('has nothing to draw for an empty plan', () => {
    expect(flowOf([], 300, 20)).toEqual({ columns: [[], [], []], bands: [] });
    const one = flowOf([{ group: 'BR150', from: { stock: 0, qc: 0, production: 100 }, to: { onTime: 100, late: 0, expected: 0, after: 0 }, tons: 100 }], 300, 20);
    expect(one.columns.map((boxes) => boxes.map(({ y, height }) => [y, height]))).toEqual([[[0, 300]], [[0, 300]], [[0, 300]]]);
  });
});

describe('what moves the plan most', () => {
  const result = planResult([order(), order({ order_no: 'SO-2', open_tons: 60 })]);
  const supply = supplyFor(result, 1, { everyDays: 14, reserveDays: 5 });
  const factors = factorsOf(result, supply, '2026-12-12');

  it('asks upwards and downwards, with the steps of the ready-made scenarios', () => {
    expect(factors.map((f) => `${f.label}: ${f.steps.map((s) => s.label).join(', ')}`)).toEqual([
      'Plant stop: 5 days', 'Next butadiene cargo: 7 days late', 'Quality control: 2 days longer, 2 days shorter', 'Demand: 15% more, 15% less', 'Butadiene price: High, Low',
    ]);
    expect(factors[0].steps[0].scenario.stop).toEqual({ start: '2026-12-13', days: 5, pair: null });     // inside the plan
    expect(factorsOf(result, { stockTons: 0, cargoes: [] }, '2026-12-12').map((f) => f.part)).not.toContain('supply');
  });

  it('puts the strongest first and leaves open what is not worked out yet', () => {
    const before = figuresOf(result, economics());
    const known = new Map([
      [scenarioKey(factors[2].steps[1].scenario), { ...before, onTime: before.onTime + 1 }],
      [scenarioKey(factors[0].steps[0].scenario), { ...before, onTime: before.onTime - 2 }],
      [scenarioKey(factors[3].steps[0].scenario), before],
    ]);
    const ranked = rankFactors(factors, 'onTime', before, (scenario) => known.get(scenarioKey(scenario)) ?? null);
    expect(ranked.slice(0, 2).map((f) => [f.part, f.most])).toEqual([['reactors', 2], ['qc', 1]]);
    expect(ranked[0].steps[0]).toMatchObject({ difference: -2, verdict: 'worse' });
    expect(ranked[1].steps.map((s) => [s.difference, s.verdict])).toEqual([[null, 'same'], [1, 'better']]);
    expect(ranked.find((f) => f.part === 'demand')!.steps.map((s) => s.difference)).toEqual([0, null]);
  });
});
