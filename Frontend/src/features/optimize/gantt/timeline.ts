/** What the rows of the Gantt show, worked out from a plan. Pure functions. */

import { daysBetween } from '@/lib/dates';

import type { Draft, Pair } from '../manualPlan';
import type { OptimizeResult, PairStatus, PlannedOrder } from '../types';

/** Width of the row names on the left. */
export const LABEL_W = 88;
const NARROWEST_DAY = 10;
/** Widths a day can be zoomed to. */
export const ZOOM = [16, 22, 30, 42, 58];

/** The day width that shows the whole plan at once. */
export function fitDay(available: number, days: number): number {
  return Math.max(NARROWEST_DAY, Math.floor(((available - LABEL_W) / Math.max(1, days)) * 100) / 100);
}

export interface Run<T> {
  value: T;
  from: number;
  days: number;
}

/** Neighbouring days with the same value, as one run. */
export function runsOf<T>(values: T[]): Run<T>[] {
  const out: Run<T>[] = [];
  values.forEach((value, day) => {
    const last = out[out.length - 1];
    if (last && last.value === value) last.days += 1;
    else out.push({ value, from: day, days: 1 });
  });
  return out;
}

export const pairStatus = (result: OptimizeResult, pair: Pair): PairStatus[] =>
  result.days.map((day) => (pair === 'RX1-2' ? day.p1 : day.p2));

/**
 * Age of a reactor pair at the start of each day and, last, after the plan:
 * its production days since the last cleaning ended (the rule of the solver).
 */
export function agesOf(status: PairStatus[], first: number, cleaningDays: number): number[] {
  const ages = [first];
  let cleaned = 0;
  status.forEach((today, day) => {
    cleaned = today === 'clean' ? cleaned + 1 : 0;
    const done = cleaned > 0 && cleaned % cleaningDays === 0;
    ages.push(done ? 0 : ages[day] + (today === 'prod' ? 1 : 0));
  });
  return ages;
}

/** Tons of each campaign, with its share of the changeover day that ends it. */
export function campaignTons(draft: Draft, result: OptimizeResult): number[] {
  let day = 0;
  return draft.campaigns.map((campaign) => {
    let tons = 0;
    for (let i = 0; i <= campaign.days; i += 1) {
      const today = result.days[day + i];
      if (!today || (i === campaign.days && !today.chg)) break;
      tons += today.parts.reduce((sum, part) => sum + (part.grade === campaign.grade ? part.tons : 0), 0);
    }
    day += campaign.days;
    return tons;
  });
}

export interface DueDay {
  onTime: number;
  late: number;
  orders: PlannedOrder[];
}

const isDue = (order: PlannedOrder) => order.in_horizon;
const isLate = (order: PlannedOrder) => order.status === 'late' || order.status === 'not_covered';

/** The orders due on each day of the plan; orders overdue before it count on its first day. */
export function ordersByDueDay(result: OptimizeResult, only?: (order: PlannedOrder) => boolean): DueDay[] {
  const days: DueDay[] = result.days.map(() => ({ onTime: 0, late: 0, orders: [] }));
  for (const order of result.planning?.orders ?? []) {
    if (!isDue(order) || (only && !only(order))) continue;
    const day = days[Math.max(0, daysBetween(result.start_date, order.due_date))];
    if (!day) continue;
    day.orders.push(order);
    if (isLate(order)) day.late += order.open_tons;
    else day.onTime += order.open_tons;
  }
  return days;
}

/** Tons past their due date and not ready, for each day. The sum over the days is the lateness in ton-days. */
export function overdueByDay(result: OptimizeResult, only?: (order: PlannedOrder) => boolean): number[] {
  const tons = result.days.map(() => 0);
  for (const order of result.planning?.orders ?? []) {
    if (!isDue(order) || !isLate(order) || (only && !only(order))) continue;
    const from = Math.max(0, daysBetween(result.start_date, order.due_date));
    const to = order.ready_date ? daysBetween(result.start_date, order.ready_date) : tons.length;
    for (let day = from; day < Math.min(to, tons.length); day += 1) tons[day] += order.open_tons;
  }
  return tons;
}

/** A round number at or above `value`, for the top of an axis. */
export function niceTop(value: number): number {
  if (value <= 0) return 1;
  const size = 10 ** Math.floor(Math.log10(value));
  return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((step) => step * size).find((top) => top >= value)!;
}
