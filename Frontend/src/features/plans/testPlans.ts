// Small plan results for tests: made-up products, orders and prices.

import type { Campaign } from '@/features/optimize/manualPlan';
import type { OptimizeResult, PlannedOrder } from '@/features/optimize/types';
import type { Economics } from '@/features/prices/api';

export function order(changes: Partial<PlannedOrder> = {}): PlannedOrder {
  return {
    order_no: 'SO-1', item_no: 10, material_no: '990101', ship_to: '7001', open_tons: 100, due_date: '2026-12-20',
    ready_date: '2026-12-18', late_days: 0, status: 'on_time', in_horizon: true, ...changes,
  };
}

const SCHEDULE: Campaign[] = [{ grade: 'BR150', days: 4 }, { grade: 'VCR412', days: 6 }];

/** A plan from 10 December on: 230 t a day, and 100 t of the old and 80 t of the new grade on the day of a change. */
export function planResult(orders: PlannedOrder[] = [order()], changes: Partial<OptimizeResult> = {}, schedule = SCHEDULE): OptimizeResult {
  const inPlan = orders.filter((o) => o.status !== 'after_horizon');
  const onTime = inPlan.filter((o) => o.status === 'on_time');
  const grades = schedule.flatMap((c) => Array.from({ length: c.days }, () => c.grade));
  const days = grades.map((grade, i) => {
    const day = 10 + i;
    const changeover = i > 0 && grades[i - 1] !== grade;
    const parts = changeover ? [{ grade: grades[i - 1], tons: 100 }, { grade, tons: 80 }] : [{ grade, tons: 230 }];
    const both = grade === 'VCR412';
    return {
      iso: `2026-12-${day}`, date: `${day} Dec`, wd: 'Mo', wknd: false, chg: changeover, cap: changeover ? 200 : null,
      main_grade: grade, parts, p1: 'prod' as const, p2: both ? ('prod' as const) : ('idle' as const),
      reactors: ['RX1', 'RX2', 'RX3', 'RX4'].map((id, r) => ({
        id, status: r < 2 || both ? ('prod' as const) : ('idle' as const), parts: r < 2 || both ? parts : [],
      })),
      rx: both ? 'RX1-4' : 'RX1-2', note: '', products: parts.map((p) => ({ material_no: p.grade === 'BR150' ? '990101' : '990501', tons: p.tons })),
    };
  });
  const total = days.flatMap((d) => d.parts).reduce((sum, p) => sum + p.tons, 0);
  const zeros = days.map(() => 0);
  const product = (material_no: string, description: string, group: string) => ({
    material_no, description, group, min_stock: 0, start_stock: 50, qc_release: zeros, shipped: zeros,
    produced: days.map((d) => d.parts.filter((p) => p.grade === group).reduce((sum, p) => sum + p.tons, 0)),
    stock: zeros, end_stock: 0, days_below_min: 0, share: 1, lookahead_tons: 0, requirement: 100, shortage: 0,
  });
  return {
    status: 'feasible', mode: 'manual', conflicts: 0, solve_s: 0, horizon_days: days.length, start_date: '2026-12-10',
    grades: [{ id: 'BR150', disp: 'BR150', slot: 1 }, { id: 'VCR412', disp: 'VCR-412', slot: 4 }],
    demand_used: {}, fulfillment: [], days, pair_notes: {}, checks: [], assumptions: [], disruptions: null,
    kpis: { status: 'ok', total_tons: total, fulfillment_pct: 100, shortage_tons: 0, changeover_days: schedule.length - 1, solve_s: 0 },
    planning: {
      snapshot_date: '2026-12-09', qc_days: 5, orders, forecast: [], warnings: [],
      products: [product('990101', 'BR150 MOCK-A', 'BR150'), product('990501', 'VCR-412 MOCK-A', 'VCR412')],
      kpis: {
        orders_in_horizon: inPlan.length, orders_on_time: onTime.length,
        orders_late: inPlan.filter((o) => o.status === 'late').length,
        orders_not_covered: inPlan.filter((o) => o.status === 'not_covered').length,
        on_time_pct: inPlan.length ? (onTime.length / inPlan.length) * 100 : 100, on_time_tons_pct: 100,
        late_ton_days: inPlan.reduce((sum, o) => sum + o.open_tons * Math.max(0, o.late_days ?? 0), 0),
        below_min_ton_days: 0, forecast_short_tons: 0,
      },
    },
    ...changes,
  };
}

const flat = (usd: number) => ({ '2026-12': usd, '2027-01': usd });

export function economics(changes: Partial<Economics> = {}): Economics {
  const priced = (butadiene: number) => ({ butadiene: flat(butadiene), price: { BR150: flat(2000), VCR412: flat(3000) } });
  return {
    months: ['2026-12', '2027-01'], last_month: '2026-11', last_butadiene: 1000, butadiene_per_ton: 1, bd_change_pct: 0,
    cases: { low: priced(800), base: priced(1000), high: priced(1500) }, held_prices: {}, ...changes,
  };
}
