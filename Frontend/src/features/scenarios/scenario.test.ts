import { describe as group, expect, it } from 'vitest';

import { figuresOf } from '@/features/plans/figures';
import { order, planResult } from '@/features/plans/testPlans';

import { effectText, effectsOf, tellScenario } from './effects';
import {
  AS_PLANNED, changesOf, changesPlan, describe, describeChanges, eventDay, isActive, mergeChanges, moneyCase, presetsFor, type ScenarioWords,
} from './scenario';
import { deliveriesOf, supplyFor, tankLevels } from './supply';

const result = planResult([order(), order({ order_no: 'SO-2', material_no: '990501', open_tons: 60, due_date: '2026-12-18' })]);
const supply = supplyFor(result, 1, { everyDays: 6, reserveDays: 2 });
const words: ScenarioWords = {
  result, supply, groupName: (id) => (id === 'VCR412' ? 'VCR-412' : id), productName: (id) => (id === '990101' ? 'BR150 MOCK-A' : id),
  countryName: () => 'Germany',
};

group('changesOf', () => {
  it('asks nothing of the planner while nothing or only money changes', () => {
    expect(changesOf(AS_PLANNED, supply)).toBeNull();
    const dearer = { ...AS_PLANNED, price: 'high' as const, voyage: { days: 5, country: null } };
    expect(changesOf(dearer, supply)).toBeNull();
    expect([isActive(AS_PLANNED), isActive(dearer), changesPlan(dearer), moneyCase(dearer)]).toEqual([false, true, false, 'high']);
    expect(moneyCase({ ...AS_PLANNED, price: 'changed', pricePct: 0 })).toBe('base');
  });

  it('puts the demand of one product on top of the general change', () => {
    const changes = changesOf({ ...AS_PLANNED, demandPct: 10, groupPct: { BR150: -20, VCR412: 0 } }, supply);
    expect(changes).toEqual({ demand: [{ pct: 10, group: null }, { pct: -20, group: 'BR150' }] });
  });

  it('lets a kept plan run until the tanks are empty, and warns a new one', () => {
    const late = { ...AS_PLANNED, cargo: { number: 1, days: 4 } };
    const kept = changesOf(late, supply)!.butadiene!;
    const warned = changesOf(late, supply, { warned: true })!.butadiene!;
    expect(kept.run_until_empty).toBe(true);
    expect(warned.run_until_empty).toBeUndefined();
    expect(kept.deliveries).toEqual(warned.deliveries);
    expect(kept.deliveries[0].date).toBe('2026-12-17');                  // planned for the 13th
    expect(changesOf({ ...AS_PLANNED, cargo: { number: 1, days: 0 } }, supply)).toBeNull();
  });

  it('keeps what the current plan assumes already', () => {
    const assumed = { qc_days: 7, order_changes: [{ order_no: 'SO-1', item_no: 10, tons: 50 }, { order_no: 'SO-2', item_no: 10, tons: 0 }] };
    expect(mergeChanges(assumed, null)).toBe(assumed);
    expect(mergeChanges(null, { qc_days: 3 })).toEqual({ qc_days: 3 });
    const both = mergeChanges(assumed, { order_changes: [{ order_no: 'SO-1', item_no: 10, due_date: '2027-01-02' }], demand: [{ pct: 5 }] })!;
    expect(both.qc_days).toBe(7);
    expect(both.demand).toEqual([{ pct: 5 }]);
    expect(both.order_changes).toEqual([{ order_no: 'SO-2', item_no: 10, tons: 0 }, { order_no: 'SO-1', item_no: 10, due_date: '2027-01-02' }]);
  });
});

group('in words', () => {
  it('names every change with its own dates and products', () => {
    expect(describe({
      ...AS_PLANNED, demandPct: 15, groupPct: { VCR412: -10 }, cargo: { number: 1, days: 7 }, price: 'changed', pricePct: -20,
      stop: { start: '2026-12-15', days: 1, pair: 'RX1-2' }, qcDays: 7, voyage: { days: 3, country: 'DE' },
      orderChanges: [{ order_no: 'SO-1', item_no: 10, due_date: '2026-12-27', tons: 80 }, { order_no: 'SO-2', item_no: 10, tons: 0 }],
      newOrders: [{ material_no: '990101', tons: 100, due_date: '2027-01-03' }],
    }, words)).toEqual([
      '15% more demand', '10% less demand for VCR-412', 'Butadiene cargo of 13 Dec 7 days late', 'Butadiene price -20%',
      'RX1-2 stops for 1 day from 15 Dec', 'Quality control takes 7 days',
      'Order SO-1/10 loads on 27 Dec instead of 20 Dec and is 80 t instead of 100 t', 'Order SO-2/10 is cancelled',
      'New order: 100 t of BR150 MOCK-A for 3 Jan', 'Ships to Germany take 3 more days',
    ]);
  });

  it('says what a saved plan assumes', () => {
    expect(describeChanges({ qc_days: 0, plant_stops: [{ start: '2026-12-15', days: 3 }], butadiene: { stock_tons: 900, deliveries: [{ date: '2026-12-20', tons: 500 }] } }, words))
      .toEqual(['Butadiene: 900 t in the tanks, cargoes on 20 Dec', 'The plant stops for 3 days from 15 Dec', 'Quality control takes 0 days']);
    // its orders have the changed date already: the one before is not known any more
    expect(describeChanges({ order_changes: [{ order_no: 'SO-1', item_no: 10, due_date: '2026-12-20', tons: 80 }] }, words)).toEqual(['Order SO-1/10 loads on 20 Dec and is 80 t instead of 100 t']);
  });
});

group('presetsFor', () => {
  it('fills the questions with the dates and products of the plan', () => {
    const presets = presetsFor(result, supply, '2026-12-11', words.productName);
    expect(presets.map((p) => p.id)).toEqual(['cargo', 'stop', 'demand', 'price', 'order', 'qc']);
    const by = Object.fromEntries(presets.map((p) => [p.id, p]));
    expect(by.cargo.detail).toBe('The cargo of 13 Dec comes 7 days late');
    expect(by.stop.scenario.stop).toEqual({ start: '2026-12-13', days: 5, pair: null });        // the plan is too short to wait longer
    expect(by.order.detail).toBe('100 t more of BR150 MOCK-A, loading 20 Dec');                  // the product with the most open tons
    expect(by.qc.scenario.qcDays).toBe(7);
  });

  it('starts events a few days from today, but inside the plan', () => {
    const long = { ...result, horizon_days: 60 };
    expect(eventDay(long, '2026-12-24')).toBe('2026-12-27');
    expect(eventDay(long, '2026-11-01')).toBe('2026-12-13');
    expect(eventDay(long, '2027-06-01')).toBe('2026-12-13');
  });
});

group('the example butadiene supply', () => {
  it('never runs dry when every cargo is on time, and does when one is late for longer than the reserve', () => {
    expect(supply.cargoes.map((c) => c.date)).toEqual(['2026-12-13', '2026-12-19']);
    const onTime = tankLevels(result, 1, deliveriesOf(supply, null));
    expect(Math.min(...onTime)).toBeGreaterThan(0);
    const afterReserve = tankLevels(result, 1, deliveriesOf(supply, { number: 1, days: 2 }));
    expect(Math.min(...afterReserve.slice(0, 4))).toBeGreaterThan(0);
    const late = tankLevels(result, 1, deliveriesOf(supply, { number: 1, days: 5 }));
    expect(late.slice(5, 8)).toEqual([0, 0, 0]);
  });

  it('follows the butadiene in a ton of rubber', () => {
    const half = supplyFor(result, 0.5, { everyDays: 6, reserveDays: 2 });
    expect(half.stockTons).toBeCloseTo(supply.stockTons / 2, 0);
  });
});

group('effectsOf', () => {
  const figures = {
    orders: 200, onTime: 160, late: 40, notCovered: 0, onTimePct: 80, lateTons: 1000, lateTonDays: 9000, production: 10_000,
    changeovers: 11, conflicts: 0, forecastShort: 400, lateValue: 3e6, margin: 17e6,
  };

  it('tells the important changes first and leaves noise out', () => {
    const after = { ...figures, onTime: 153, lateTonDays: 11_000, production: 9_520, margin: 16.95e6, forecastShort: 402 };
    const effects = effectsOf(figures, after);
    expect(effectText(effects)).toBe('7 fewer orders on time, 480 t less output');
    expect(effects.every((e) => e.verdict === 'worse')).toBe(true);
  });

  it('says when the same orders wait longer', () => {
    expect(effectText(effectsOf(figures, { ...figures, lateTonDays: 9500 }))).toBe('late orders wait longer');
    expect(effectText(effectsOf(figures, { ...figures, onTime: 161, conflicts: 1 }))).toBe('breaks 1 plant rule, 1 more order on time');
    expect(effectsOf(figures, figures)).toEqual([]);
  });
});

group('tellScenario', () => {
  const judged = (orders: Parameters<typeof planResult>[0]) => ({ result: planResult(orders), figures: figuresOf(planResult(orders), null) });
  const [one, two] = [order(), order({ order_no: 'SO-2', open_tons: 60 })];
  const late = { ready_date: '2026-12-26', late_days: 6, status: 'late' as const };
  const plan = judged([one, two]);

  it('tells the orders it is about apart from the others', () => {
    const scenario = { ...AS_PLANNED, orderChanges: [{ order_no: 'SO-1', item_no: 10, due_date: '2026-12-14' }], newOrders: [{ material_no: '990101', tons: 100, due_date: '2026-12-19' }] };
    const moved = order({ due_date: '2026-12-14', late_days: 4, status: 'late' });
    const taken = order({ order_no: 'NEW-1', item_no: 1, due_date: '2026-12-19' });
    expect(tellScenario(scenario, plan, judged([moved, two, taken]))).toEqual({
      text: 'as many of the other orders are on time as before. The new order can load on time. Order SO-1/10 is ready on 18 Dec, 4 days late.', worse: true,
    });
    expect(tellScenario(scenario, plan, judged([one, { ...two, ...late }, taken])).text)
      .toBe('1 fewer of the other orders on time. The new order can load on time. Order SO-1/10 can load on time.');
  });

  it('does not call a cancelled order late', () => {
    const cancelled = { ...AS_PLANNED, orderChanges: [{ order_no: 'SO-2', item_no: 10, tons: 0 }] };
    expect(tellScenario(cancelled, plan, judged([one]))).toEqual({ text: 'as many of the other orders are on time as before.', worse: false });
  });

  it('says when an order it is about lies after the plan', () => {
    const scenario = { ...AS_PLANNED, orderChanges: [{ order_no: 'SO-1', item_no: 10, due_date: '2027-01-15' }] };
    const moved = order({ due_date: '2027-01-15', ready_date: null, late_days: null, status: 'after_horizon', in_horizon: false });
    expect(tellScenario(scenario, plan, judged([moved, two]))).toEqual({
      text: 'as many of the other orders are on time as before. Order SO-1/10 loads after the plan ends.', worse: false,
    });
  });

  it('is about every order when the scenario has none of its own', () => {
    const stop = { ...AS_PLANNED, stop: { start: '2026-12-12', days: 2, pair: null } };
    expect(tellScenario(stop, plan, judged([one, { ...two, ...late }]))).toEqual({ text: '1 fewer order on time.', worse: true });
    expect(tellScenario(stop, plan, plan).text).toBe('as many orders are on time as before.');
    expect(tellScenario(stop, plan, plan, { nothing: 'as good as the current plan' }).text).toBe('as good as the current plan.');
  });
});
