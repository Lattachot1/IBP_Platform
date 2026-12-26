import { describe, expect, it } from 'vitest';

import { economics, order, planResult } from '@/features/plans/testPlans';

import { dayFacts, highestStock } from './dayFacts';
import { headlineOf, issuesOf } from './issues';

const name = (group: string) => (group === 'VCR412' ? 'VCR-412' : group);
const TODAY = '2026-12-12';

const ORDERS = [
  order({ order_no: 'SO-1' }),
  order({ order_no: 'SO-2', due_date: '2026-12-11', ready_date: '2026-12-16', late_days: 5, status: 'late', open_tons: 30 }),       // before anything new is released
  order({ order_no: 'SO-3', material_no: '990501', due_date: '2026-12-16', ready_date: '2026-12-19', late_days: 3, status: 'late', open_tons: 40 }),
  order({ order_no: 'SO-4', material_no: '990501', due_date: '2026-12-17', ready_date: null, late_days: null, status: 'not_covered', open_tons: 10 }),
  order({ order_no: 'SO-5', due_date: '2027-02-01', in_horizon: false, status: 'after_horizon' }),
];
const plan = (changes: Parameters<typeof planResult>[1] = {}) => planResult(ORDERS, changes);
/** The products of the test plan ask for 100 t each and make 1,020 and 1,230 t. */
const wanted = (requirement: Record<string, number>, result = plan()) => {
  result.planning!.products.forEach((p) => { p.requirement = requirement[p.group] ?? p.produced.reduce((a, b) => a + b, 0); });
  return result;
};

describe('issues of a plan', () => {
  const ids = (result = wanted({}), prices: Parameters<typeof issuesOf>[1] = null, today = TODAY) => issuesOf(result, prices, name, today).map((i) => i.id);

  it('tells orders that were lost before the start from those a schedule can move', () => {
    const [lost, vcr, ...others] = issuesOf(wanted({}), economics(), name, TODAY);
    expect(lost).toMatchObject({ id: 'lost', owner: 'Commercial', title: '1 order no plan can make on time' });
    expect(lost.detail).toContain('30 t, worth $60k. They load before 15 Dec');
    expect(vcr).toMatchObject({ id: 'late:VCR412', title: 'VCR-412: 2 late orders' });
    expect(vcr.detail).toBe('50 t, worth $150k, some of them not covered at all. The plant makes VCR-412 again from 14 Dec.');
    expect(others.map((i) => i.id)).toEqual(['price']);
  });

  it('names forecast the plan leaves open and output nobody asked for', () => {
    const result = wanted({ BR150: 300 });
    result.planning!.forecast = [{ group: 'VCR412', month: '2027-01', source: 'engine', forecast: 500, ordered: 0, not_yet_ordered: 500, share_in_horizon: 1, to_produce: 500, deadline: '2027-01-31', short_tons: 120 }];
    const issues = issuesOf(result, null, name, TODAY);
    expect(issues.find((i) => i.id === 'forecast:VCR412')).toMatchObject({ title: 'VCR-412: 120 t of the forecast are not planned', detail: 'Expected in Jan 2027, not ordered yet.' });
    expect(issues.find((i) => i.id === 'surplus:BR150')?.title).toBe('BR150: 720 t more than anybody asked for');
    expect(issues.find((i) => i.id === 'surplus:BR150')?.detail).toContain('about 4 days of output');
  });

  it('weighs the butadiene price and warns of old data', () => {
    const prices = economics();
    const price = issuesOf(wanted({}), prices, name, TODAY).find((i) => i.id === 'price')!;
    expect(price.title).toBe('$1.1M of margin depend on the butadiene price');         // 2,250 t at $500 more a ton
    expect(ids(wanted({}), economics({ last_month: '2026-08' }))).toContain('price-data');
    expect(ids()).not.toContain('stock-data');
    expect(ids(wanted({}), null, '2026-12-24')).toContain('stock-data');
  });

  it('puts broken plant rules first', () => {
    expect(ids(wanted({}, plan({ conflicts: 2 })))[0]).toBe('rules');
    expect(issuesOf(planResult([order()], { planning: undefined }), null, name, TODAY)).toEqual([]);
  });
});

describe('headline', () => {
  it('says how many orders are on time and which products are late', () => {
    expect(headlineOf(plan(), economics(), name)).toBe('1 of 4 orders are ready on time. The other 3, worth $210k, come late, most of them VCR-412 (2) and BR150 (1).');
    expect(headlineOf(planResult([order()]), null, name)).toBe('All 1 orders are ready on their loading date.');
    expect(headlineOf(planResult([]), null, name)).toBe('No order is due in this plan.');
  });
});

describe('a day of the plan', () => {
  it('shows what runs, what loads and what comes next', () => {
    const facts = dayFacts(plan(), 6, name);
    expect(facts).toMatchObject({ iso: '2026-12-16', running: [{ grade: 'VCR412', tons: 230 }], tons: 230, toLoad: { orders: 1, tons: 40, late: 1 }, next: [] });
    expect(facts.reactors.every((r) => r.grade === 'VCR412' && r.status === 'prod')).toBe(true);
    const first = dayFacts(plan(), 0, name);
    expect(first.next).toEqual(['VCR-412 from 14 Dec']);
    expect(first.reactors[3]).toEqual({ id: 'RX4', status: 'idle', grade: null });
  });

  it('counts what quality control releases: the lots that waited there and the output of some days before', () => {
    const result = plan();
    result.planning!.products[0].qc_release = result.days.map((_, i) => (i === 1 ? 40 : 0));
    const released = result.days.map((_, i) => dayFacts(result, i, name).released);
    expect(released).toEqual([0, 40, 0, 0, 0, 230, 230, 230, 230, 180]);
  });

  it('finds the highest stock of the plan', () => {
    const result = plan();
    result.planning!.products[0].stock = result.days.map((_, i) => i * 10);
    expect(highestStock(result)).toBe(90);
    expect(dayFacts(result, 9, name).stock).toBe(90);
  });
});
