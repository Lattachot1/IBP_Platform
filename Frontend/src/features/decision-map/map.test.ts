import { describe, expect, it } from 'vitest';

import type { PlantRules } from '@/features/optimize/types';
import { planDeliveries } from '@/features/logistics/deliveries';
import { economics, order, planResult } from '@/features/plans/testPlans';
import { AS_PLANNED } from '@/features/scenarios/scenario';
import { supplyFor } from '@/features/scenarios/supply';

import { factsOf, followersOf, rulesInWords } from './facts';
import { averageButadiene, carries, changedParts, LINKS, partsOf, type PartId, type Picture, type Setting } from './map';

const orders = [order(), order({ order_no: 'SO-2', open_tons: 60 }), order({ order_no: 'SO-3', material_no: '990501', open_tons: 40 })];
const late = { ready_date: '2026-12-26', late_days: 6, status: 'late' as const };
const base = planResult(orders);
const lanes = {
  home: 'TH', through: '2026-08', months: 24, port: { days: 6, slow_days: 10, shipments: 90 },
  lanes: [{ ship_to: '7001', country: 'DE', place: 'HAMBURG', incoterm: null, shipments: 3, tons: 60, last_month: '2026-08', transit_days: 30, transit_slow_days: 40, freight_usd_t: 90 }],
};
const name = (code: string) => (code === 'DE' ? 'Germany' : code);
const picture = (result = base, money: Picture['money'] = 'base', voyage: { days: number; country: null } | null = null): Picture =>
  ({ result, money, deliveries: planDeliveries(result, lanes, name, voyage) });
const setting = (changes: Partial<Setting> = {}): Setting =>
  ({ plan: base, economics: economics(), supply: supplyFor(base, 1, { everyDays: 14, reserveDays: 5 }), scenario: AS_PLANNED, today: '2026-12-12', ...changes });
const current = picture();
const changesOf = (shown: Picture, set = setting()) => {
  const parts = partsOf(current, shown, set);
  return Object.fromEntries((Object.keys(parts) as PartId[]).filter((id) => parts[id].change).map((id) => [id, `${parts[id].change!.text}, ${parts[id].change!.tone}`]));
};

describe('the parts of a plan', () => {
  it('shows the figures of the current plan, and no changes', () => {
    const parts = partsOf(current, current, setting());
    const shown = (id: PartId) => [parts[id].value, parts[id].unit, parts[id].detail].filter(Boolean).join(' ');
    expect(shown('demand')).toBe('200 t 200 t ordered, 0 t expected');
    expect(shown('supply')).toBe('1 cargo The next on 17 Dec, an example');
    expect(shown('production')).toBe('2,250 t 2 campaigns, 0 t of the forecast open');
    expect(shown('stock')).toBe('100 t On 9 Dec 2026, 0 t more in QC');
    expect(shown('qc')).toBe('5 days 1,100 t released in the plan');                // what is made on the first five days
    expect(shown('orders')).toBe('3 of 3 on time None late');
    expect(shown('arrival')).toBe('3 of 3 as planned 3 by sea, 0 by truck');
    expect(shown('price')).toBe('$1,000 a ton $800 to $1,500 expected');
    expect(parts.selling.value).toBe('$2,547');                                      // 1,020 t at $2,000 and 1,230 t at $3,000
    expect(shown('margin')).toBe('$3.5M $2.4M to $3.9M with the price');
    expect(Object.values(parts).every((part) => part.change === null)).toBe(true);
  });

  it('follows a change from the plant to the customer, and leaves the rest alone', () => {
    const kept = planResult([{ ...orders[0], ...late }, orders[1], orders[2]]);
    kept.days = kept.days.map((day, i) => (i === 6 ? { ...day, parts: [], p1: 'stop', p2: 'stop' } : day));
    kept.kpis.total_tons -= 230;
    kept.planning!.products[1].produced[6] = 0;
    expect(changesOf(picture(kept))).toEqual({
      reactors: '1 day stopped, worse', production: '-230 t, worse', orders: '-1 on time, worse', arrival: '-1 as planned, worse', margin: '-$460k, worse',
    });
    const parts = partsOf(current, picture(kept), setting());
    expect(LINKS.filter((link) => carries(link, parts)).map((link) => `${link.from} > ${link.to}`)).toEqual(['reactors > production', 'orders > arrival', 'production > margin']);
  });

  it('knows prices and voyages that leave the schedule alone', () => {
    expect(changesOf(picture(base, 'high'))).toEqual({ price: '+$500, worse', margin: '-$1.1M, worse' });
    expect(changesOf(picture(base, 'base', { days: 10, country: null }))).toEqual({ arrival: '-3 as planned, worse' });
    expect(averageButadiene(base, economics(), 'low')).toBe(800);
  });

  it('tells late orders that wait longer when their number is the same', () => {
    const was = planResult([{ ...orders[0], ...late }]);
    const is = planResult([{ ...orders[0], ...late, late_days: 9, ready_date: '2026-12-29' }]);
    const parts = partsOf(picture(was), picture(is), setting());
    expect([parts.orders.change, parts.arrival.change]).toEqual([{ text: 'late ones wait longer', tone: 'worse' }, { text: 'late ones come later', tone: 'worse' }]);
  });

  it('shows a late cargo only in the plans that know of it', () => {
    const scenario = { ...AS_PLANNED, cargo: { number: 1, days: 7 } };
    const kept = planResult(orders, { disruptions: { stopped_tons: 0, butadiene: { tons_per_ton: 1, days: [], short_tons: 300, first_short_day: '2026-12-18' } } });
    const parts = partsOf(current, picture(kept), setting({ scenario }));
    expect(parts.supply).toMatchObject({ detail: '17 Dec comes on 24 Dec, tanks empty from 18 Dec', change: { text: '7 days late', tone: 'worse' } });
    // a new plan makes less on those days instead: its tanks do not run empty
    expect(partsOf(current, picture({ ...kept, mode: 'cspat' }), setting({ scenario })).supply.detail).toBe('17 Dec comes on 24 Dec, less output from 18 Dec');
    expect(partsOf(current, current, setting({ scenario })).supply.detail).toBe('The next on 17 Dec, an example');
  });

  it('works without prices and destinations', () => {
    const parts = partsOf(current, { ...current, deliveries: null }, setting({ economics: null }));
    expect([parts.price.value, parts.selling.value, parts.margin.value]).toEqual(['-', '-', '-']);
    expect(parts.arrival).toMatchObject({ value: '-', detail: 'Destinations not known', change: null });
  });

  it('marks the parts a scenario changes', () => {
    const marked = (changes: Partial<typeof AS_PLANNED>) => Array.from(changedParts({ ...AS_PLANNED, ...changes }));
    expect(marked({})).toEqual([]);
    expect(marked({ price: 'changed' })).toEqual([]);
    expect(marked({ demandPct: 10, cargo: { number: 1, days: 0 }, stop: { start: '2026-12-15', days: 3, pair: null }, qcDays: 7, price: 'high' })).toEqual(['demand', 'reactors', 'qc', 'price']);
    expect(marked({ orderChanges: [{ order_no: 'SO-1', item_no: 10, tons: 0 }], voyage: { days: 5, country: 'DE' } })).toEqual(['orders', 'arrival']);
  });
});

describe('what stands behind a part', () => {
  const rows = (id: PartId, shown = current, set = setting()) => (factsOf(id, shown, set, name)?.rows ?? []).map((row) => `${row.label}: ${row.value}`);

  it('breaks the figures down', () => {
    const behind = picture(planResult([{ ...orders[0], ...late }, orders[1], orders[2]]));
    expect(rows('orders', behind)).toEqual(['BR150: 1 of 2 late, 100 t', 'VCR-412: All 1 on time']);
    expect(rows('arrival', behind)).toEqual(['Germany: 1 of 3 late']);
    expect(rows('demand')).toEqual(['BR150: 160 t, 100% ordered', 'VCR-412: 40 t, 100% ordered']);
    expect(rows('selling')).toEqual(['BR150: $2,000', 'VCR-412: $3,000']);
    expect(rows('price')).toEqual(['Nov 2026, last known: $1,000', 'Dec 2026: $1,000, $800 to $1,500']);
    expect(rows('margin')).toEqual(['Output at selling prices: $5.7M', 'Butadiene in it: $2.3M', 'Left over a ton: $1,547']);
    expect(rows('margin', picture(base, 'high'))[1]).toBe('Butadiene in it: $3.4M');
    expect(rows('supply', current, setting({ supply: null }))).toEqual([]);
    expect(rows('production')).toEqual(['BR150: 10 Dec to 13 Dec, 920 t', 'VCR-412: 14 Dec to 19 Dec, 1,330 t']);
    expect(rows('production', current, setting({ today: '2026-12-14' }))).toEqual(['VCR-412: 14 Dec to 19 Dec, 1,330 t']);
    expect(factsOf('production', current, setting({ today: '2027-03-01' }), name)?.title).toBe('The last ones');
  });

  it('puts the plant rules into words', () => {
    const rules: PlantRules = {
      daily_tons: {}, min_run_days: { BR150: 2, VCR412: 5 }, transitions: [['BR150', 'VCR412']], vcr_grades: ['VCR412'], vcr_min_days: 8, cleaning_days: 7, max_age_days: 60, qc_days: 5, butadiene_per_ton: 1,
    };
    const disp = (group: string) => (group === 'VCR412' ? 'VCR-412' : group);
    expect(rulesInWords(rules, disp)[0]).toBe('VCR-412 needs all four reactors, at least 8 days in a row');
    expect(rulesInWords({ ...rules, vcr_grades: ['VCR412', 'VCR617'] }, disp)[0]).toBe('VCR-412 and VCR617 need all four reactors, at least 8 days in a row');
    expect(followersOf(rules, ['BR150', 'VCR412'], disp)).toEqual([{ label: 'BR150', group: 'BR150', value: 'VCR-412' }, { label: 'VCR-412', group: 'VCR412', value: 'None' }]);
  });
});
