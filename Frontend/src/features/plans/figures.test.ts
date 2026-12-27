import { describe, expect, it } from 'vitest';

import { atMonth, compareFigure, figureInfo, figuresOf, marginOf, orderMoves, outputByGroup } from './figures';
import { economics, order, planResult } from './testPlans';

const late = order({ order_no: 'SO-2', open_tons: 40, status: 'late', late_days: 5, ready_date: '2026-12-25' });
const uncovered = order({ order_no: 'SO-3', open_tons: 10, status: 'not_covered', late_days: null, ready_date: null, material_no: '990501' });
const afterwards = order({ order_no: 'SO-4', status: 'after_horizon', in_horizon: false, due_date: '2027-02-01' });

describe('figuresOf', () => {
  it('counts late and uncovered orders and values them at the price of their due month', () => {
    const figures = figuresOf(planResult([order(), late, uncovered, afterwards]), economics());
    expect(figures).toMatchObject({ orders: 3, onTime: 1, late: 1, notCovered: 1, lateTons: 50, lateTonDays: 200, changeovers: 1 });
    expect(figures.lateValue).toBe(40 * 2000 + 10 * 3000);
  });

  it('values the output against the butadiene in it, for every price case', () => {
    const plan = planResult();                      // 4 x 230 + 100 t BR150, 80 + 5 x 230 t VCR412
    const margin = (butadiene: number) => 1020 * (2000 - butadiene) + 1230 * (3000 - butadiene);
    expect(marginOf(plan, economics())).toBe(margin(1000));
    expect(marginOf(plan, economics(), 'high')).toBe(margin(1500));
    expect(marginOf(plan, economics({ butadiene_per_ton: 0 }))).toBe(margin(0));
  });

  it('splits the output and its value by group', () => {
    expect(outputByGroup(planResult(), economics())).toEqual({ BR150: { tons: 1020, margin: 1020 * 1000 }, VCR412: { tons: 1230, margin: 1230 * 2000 } });
    expect(outputByGroup(planResult(), null).BR150).toEqual({ tons: 1020, margin: 0 });
  });

  it('has no money figures without prices', () => {
    expect(figuresOf(planResult(), null)).toMatchObject({ lateValue: null, margin: null });
  });
});

describe('atMonth', () => {
  it('holds the nearest known month outside the forecast', () => {
    const values = { '2026-12': 1, '2027-01': 2 };
    expect([atMonth(values, '2026-10'), atMonth(values, '2027-01'), atMonth(values, '2027-05')]).toEqual([1, 2, 2]);
    expect(atMonth(undefined, '2027-01')).toBeNull();
    expect(atMonth({}, '2027-01')).toBeNull();
  });
});

describe('compareFigure', () => {
  const before = figuresOf(planResult([order(), late]), economics());
  const after = figuresOf(planResult([order(), { ...late, late_days: 9 }]), economics());

  it('knows which direction is good', () => {
    expect(compareFigure(figureInfo('lateTonDays'), before, after)).toEqual({ difference: 160, verdict: 'worse' });
    expect(compareFigure(figureInfo('lateTonDays'), after, before)).toEqual({ difference: -160, verdict: 'better' });
    expect(compareFigure(figureInfo('onTime'), before, after)).toEqual({ difference: 0, verdict: 'same' });
  });

  it('has no answer when a figure is missing', () => {
    expect(compareFigure(figureInfo('margin'), before, figuresOf(planResult(), null))).toBeNull();
  });
});

describe('orderMoves', () => {
  it('lists the orders that get later or earlier, the heaviest first', () => {
    const small = order({ order_no: 'SO-5', open_tons: 5, status: 'late', late_days: 2 });
    const moves = orderMoves(
      planResult([order(), late, small]),
      planResult([order({ status: 'late', late_days: 3 }), { ...late, status: 'on_time', late_days: 0 }, small]),
    );
    expect(moves.map((m) => [m.order.order_no, m.days, m.verdict])).toEqual([['SO-1', 3, 'worse'], ['SO-2', -5, 'better']]);
  });

  it('has no number of days for an order that is no longer covered', () => {
    const [move] = orderMoves(planResult([order()]), planResult([order({ status: 'not_covered', late_days: null })]));
    expect([move.days, move.verdict]).toEqual([null, 'worse']);
  });

  it('counts a new order as late only when it is', () => {
    expect(orderMoves(planResult([]), planResult([order()]))).toEqual([]);
    expect(orderMoves(planResult([]), planResult([late]))).toHaveLength(1);
  });
});
