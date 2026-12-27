// What a plan achieves, in the figures every page compares. Pure functions.

import type { OptimizeResult, PlannedOrder } from '@/features/optimize/types';
import type { Economics } from '@/features/prices/api';
import { monthOf } from '@/lib/dates';
import { formatRounded, formatUsd, signed, signedUsd } from '@/lib/format';

export type EconomicsCaseId = keyof Economics['cases'];

export interface PlanFigures {
  /** orders due within the plan */
  orders: number;
  onTime: number;
  late: number;
  notCovered: number;
  onTimePct: number;
  /** tons of the late and the uncovered orders */
  lateTons: number;
  lateTonDays: number;
  production: number;
  changeovers: number;
  conflicts: number;
  forecastShort: number;
  /** USD the late and uncovered orders are worth at the expected prices; null without prices */
  lateValue: number | null;
  /** USD: the output at forecast prices minus the butadiene in it; null without prices */
  margin: number | null;
}

/** The value of a month; outside the forecast the nearest month is held. */
export function atMonth(values: Record<string, number> | undefined, month: string): number | null {
  if (!values) return null;
  if (month in values) return values[month];
  const months = Object.keys(values).sort();
  if (!months.length) return null;
  return values[month < months[0] ? months[0] : months[months.length - 1]];
}

/** USD per ton of a group sold in a month. */
export function priceOf(economics: Economics, group: string, month: string, which: EconomicsCaseId = 'base'): number | null {
  return atMonth(economics.cases[which]?.price[group], month);
}

export interface GroupOutput {
  tons: number;
  /** USD: at forecast prices minus the butadiene in it */
  margin: number;
}

/** What the plan makes of each group, and what that is worth. */
export function outputByGroup(result: OptimizeResult, economics: Economics | null, which: EconomicsCaseId = 'base'): Record<string, GroupOutput> {
  const groups: Record<string, GroupOutput> = {};
  for (const day of result.days) {
    const month = monthOf(day.iso);
    const butadiene = atMonth(economics?.cases[which]?.butadiene, month) ?? 0;
    for (const part of day.parts) {
      const price = economics && priceOf(economics, part.grade, month, which);
      const group = groups[part.grade] ??= { tons: 0, margin: 0 };
      group.tons += part.tons;
      if (economics && price !== null) group.margin += part.tons * (price - economics.butadiene_per_ton * butadiene);
    }
  }
  return groups;
}

/** Output of the plan at forecast prices minus the butadiene in it, in USD. */
export const marginOf = (result: OptimizeResult, economics: Economics, which: EconomicsCaseId = 'base'): number =>
  Object.values(outputByGroup(result, economics, which)).reduce((usd, group) => usd + group.margin, 0);

/** material number -> plant group */
export function groupsOfMaterials(result: OptimizeResult): Record<string, string> {
  return Object.fromEntries((result.planning?.products ?? []).map((p) => [p.material_no, p.group]));
}

export const orderKey = (order: Pick<PlannedOrder, 'order_no' | 'item_no'>) => `${order.order_no}/${order.item_no}`;

/** Due within the plan, and not ready on the day it is due. */
export const isLate = (order: PlannedOrder) => order.status === 'late' || order.status === 'not_covered';

/** USD an order is worth at the forecast price of its due month. */
export function orderValue(order: PlannedOrder, group: string | undefined, economics: Economics, which: EconomicsCaseId = 'base'): number | null {
  const price = group ? priceOf(economics, group, monthOf(order.due_date), which) : null;
  return price === null ? null : order.open_tons * price;
}

export function figuresOf(result: OptimizeResult, economics: Economics | null, which: EconomicsCaseId = 'base'): PlanFigures {
  const kpis = result.planning?.kpis;
  const late = (result.planning?.orders ?? []).filter(isLate);
  const groups = groupsOfMaterials(result);
  return {
    orders: kpis?.orders_in_horizon ?? 0,
    onTime: kpis?.orders_on_time ?? 0,
    late: kpis?.orders_late ?? 0,
    notCovered: kpis?.orders_not_covered ?? 0,
    onTimePct: kpis?.on_time_pct ?? 100,
    lateTons: late.reduce((sum, o) => sum + o.open_tons, 0),
    lateTonDays: kpis?.late_ton_days ?? 0,
    production: result.kpis.total_tons,
    changeovers: result.kpis.changeover_days,
    conflicts: result.conflicts ?? 0,
    forecastShort: kpis?.forecast_short_tons ?? 0,
    lateValue: economics && late.reduce((sum, o) => sum + (orderValue(o, groups[o.material_no], economics) ?? 0), 0),
    margin: economics && marginOf(result, economics, which),
  };
}

// ------------------------------------------------------------- comparing plans

export interface FigureInfo {
  key: keyof PlanFigures;
  label: string;
  /** what the figure counts, for a tooltip */
  hint: string;
  better: 'higher' | 'lower';
  format: (value: number) => string;
  change: (difference: number) => string;
  /** a smaller change than this is no change; the margin moves a little whenever a changeover day is shared out in another way */
  smallest: number;
}

const tons = (n: number) => `${formatRounded(n)} t`;
const signedTons = (n: number) => `${signed(n)} t`;
const count = (n: number) => formatRounded(n);

/** The figures of a comparison, most important first. */
export const FIGURES: FigureInfo[] = [
  { key: 'onTime', label: 'Orders on time', hint: 'Orders due in the plan that are ready on their loading date', better: 'higher', format: count, change: (n) => signed(n), smallest: 0.5 },
  { key: 'lateTons', label: 'Late orders', hint: 'Tons of the orders that are ready too late or not covered', better: 'lower', format: tons, change: signedTons, smallest: 0.5 },
  { key: 'lateTonDays', label: 'Late ton-days', hint: 'Late tons times the days they are late', better: 'lower', format: count, change: (n) => signed(n), smallest: 0.5 },
  { key: 'lateValue', label: 'Value of late orders', hint: 'Late orders at the expected selling price', better: 'lower', format: formatUsd, change: signedUsd, smallest: 500 },
  { key: 'production', label: 'Production', hint: 'Output over the whole plan', better: 'higher', format: tons, change: signedTons, smallest: 0.5 },
  { key: 'forecastShort', label: 'Forecast not covered', hint: 'Expected demand that is not ordered yet and that the plan does not produce', better: 'lower', format: tons, change: signedTons, smallest: 0.5 },
  { key: 'changeovers', label: 'Changeover days', hint: 'Days that switch from one grade to the next', better: 'lower', format: count, change: (n) => signed(n), smallest: 0.5 },
  { key: 'margin', label: 'Margin over butadiene', hint: 'Output at forecast selling prices minus the butadiene in it; other costs are not in the client files', better: 'higher', format: formatUsd, change: signedUsd, smallest: 50_000 },
  { key: 'conflicts', label: 'Rule conflicts', hint: 'Plant rules the schedule breaks', better: 'lower', format: count, change: (n) => signed(n), smallest: 0.5 },
];

export const figureInfo = (key: keyof PlanFigures) => FIGURES.find((f) => f.key === key)!;

export type Verdict = 'better' | 'worse' | 'same';

export function compareFigure(info: FigureInfo, before: PlanFigures, after: PlanFigures): { difference: number; verdict: Verdict } | null {
  const [a, b] = [before[info.key], after[info.key]];
  if (a === null || b === null) return null;
  const difference = b - a;
  if (Math.abs(difference) < info.smallest) return { difference: 0, verdict: 'same' };
  return { difference, verdict: difference > 0 === (info.better === 'higher') ? 'better' : 'worse' };
}

/** How one order's delivery differs between two plans. */
export interface OrderMove {
  before: PlannedOrder | null;
  after: PlannedOrder | null;
  order: PlannedOrder;
  /** days later (+) or earlier (-); null when it is not covered in one of the plans */
  days: number | null;
  verdict: Verdict;
}

const lateness = (o: PlannedOrder) => (o.status === 'not_covered' ? Number.POSITIVE_INFINITY : Math.max(0, o.late_days ?? 0));

/** Orders whose delivery gets better or worse, the heaviest changes first. */
export function orderMoves(before: OptimizeResult, after: OptimizeResult): OrderMove[] {
  const earlier = new Map((before.planning?.orders ?? []).map((o) => [orderKey(o), o]));
  const moves: OrderMove[] = [];
  for (const now of after.planning?.orders ?? []) {
    const then = earlier.get(orderKey(now)) ?? null;
    earlier.delete(orderKey(now));
    const was = then ? lateness(then) : 0;                 // a new order counts against "on time"
    const is = lateness(now);
    if (was === is) continue;
    const known = Number.isFinite(was) && Number.isFinite(is);
    moves.push({ before: then, after: now, order: now, days: known ? is - was : null, verdict: is > was ? 'worse' : 'better' });
  }
  const weight = (m: OrderMove) => m.order.open_tons * Math.min(60, Math.abs(m.days ?? 60));
  return moves.sort((a, b) => weight(b) - weight(a));
}
