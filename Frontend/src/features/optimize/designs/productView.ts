/** One product group in a plan, and the edits the design prototypes add. Pure functions. */

import { isLate } from '@/features/plans/figures';

import { ordersByDueDay, overdueByDay, type DueDay } from '../gantt/timeline';
import { campaignAt, campaignStarts, normalize, resizeCampaign, type Campaign, type Draft } from '../manualPlan';
import type { OptimizeResult, PlannedOrder, PlantRules } from '../types';

export interface ProductView {
  group: string;
  /** tons per plan day */
  made: number[];
  /** in stock after the shipments of the day; a product that is short counts as zero, its orders are in `waiting` */
  stock: number[];
  /** ordered tons past their loading date and not ready */
  waiting: number[];
  due: DueDay[];
  /** tons so far: what could be shipped, and what the orders ask for */
  available: number[];
  needed: number[];
  minStock: number;
  orders: PlannedOrder[];
  onTime: number;
  lateTons: number;
  madeTons: number;
}

const total = (values: number[]) => values.reduce((sum, v) => sum + v, 0);

function running(values: number[]): number[] {
  let sum = 0;
  return values.map((v) => { sum += v; return sum; });
}

/** `group` null: every product together. */
export function productView(result: OptimizeResult, group: string | null): ProductView {
  const products = (result.planning?.products ?? []).filter((p) => group === null || p.group === group);
  const materials = new Set(products.map((p) => p.material_no));
  const only = (o: PlannedOrder) => group === null || materials.has(o.material_no);
  const perDay = (value: (p: (typeof products)[number], day: number) => number) =>
    result.days.map((_, day) => products.reduce((sum, p) => sum + value(p, day), 0));
  const orders = (result.planning?.orders ?? []).filter((o) => o.in_horizon && only(o));
  const due = ordersByDueDay(result, only);
  const shipped = running(perDay((p, day) => p.shipped[day] ?? 0));
  const made = result.days.map((day) => total(day.parts.filter((p) => group === null || p.grade === group).map((p) => p.tons)));
  return {
    group: group ?? 'every product',
    made,
    stock: perDay((p, day) => Math.max(0, p.stock[day] ?? 0)),
    waiting: overdueByDay(result, only),
    due,
    // what is left after the shipments, plus those shipments
    available: perDay((p, day) => p.stock[day] ?? 0).map((left, day) => left + shipped[day]),
    needed: shipped,
    minStock: total(products.map((p) => p.min_stock)),
    orders,
    onTime: orders.filter((o) => !isLate(o)).length,
    lateTons: total(orders.filter(isLate).map((o) => o.open_tons)),
    madeTons: total(made),
  };
}

/** The group to show first: the one with the most late tons. */
export function mostUrgent(result: OptimizeResult, groups: string[]): string | null {
  const late = groups.map((group) => ({ group, tons: productView(result, group).lateTons }));
  return late.sort((a, b) => b.tons - a.tons)[0]?.group ?? null;
}

/** Make `grade` from day `from` to day `to`, whatever was planned there. */
export function paintDays(draft: Draft, from: number, to: number, grade: string): Draft {
  const mains = draft.campaigns.flatMap((c) => Array.from({ length: c.days }, () => c.grade));
  const [first, last] = [Math.max(0, Math.min(from, to)), Math.min(mains.length - 1, Math.max(from, to))];
  for (let day = first; day <= last; day += 1) mains[day] = grade;
  const campaigns: Campaign[] = [];
  mains.forEach((g) => {
    const before = campaigns[campaigns.length - 1];
    if (before?.grade === g) before.days += 1;
    else campaigns.push({ grade: g, days: 1 });
  });
  // the reactor pairs keep their days
  const starts = campaignStarts(draft);
  const next = { ...draft, campaigns };
  const newStarts = campaignStarts(next);
  const pair_plan = draft.pair_plan.map((s) => {
    const day = starts[s.campaign] + s.offset;
    const campaign = campaignAt(next, day);
    return { campaign, offset: day - newStarts[campaign], pair: s.pair };
  });
  return normalize({ ...next, pair_plan });
}

/** Longest and shortest a campaign can be made without touching more than one neighbour. */
export function lengthLimits(draft: Draft, index: number): { from: number; to: number } {
  const days = draft.campaigns[index].days;
  const neighbour = draft.campaigns[index + 1] ?? draft.campaigns[index - 1];
  return neighbour ? { from: 1, to: days + neighbour.days - 1 } : { from: days, to: days };
}

/** A new length: the next campaign gives or takes the days, for the last campaign the one before it. */
export function setLength(draft: Draft, index: number, days: number): Draft {
  if (index < draft.campaigns.length - 1) return resizeCampaign(draft, index, days);
  if (index === 0) return draft;
  const { from, to } = lengthLimits(draft, index);
  const want = Math.min(to, Math.max(from, days));
  return resizeCampaign(draft, index - 1, draft.campaigns[index - 1].days + draft.campaigns[index].days - want);
}

/** The shortest run of a grade the plant rules allow. */
export const shortestRun = (rules: PlantRules | null, grade: string) => rules?.min_run_days[grade] ?? 2;

/** Days for a new run: one that needs every reactor must fill their shortest time by itself. */
export const newRunDays = (rules: PlantRules | null, grade: string) =>
  Math.max(rules?.min_run_days[grade] ?? 2, rules?.vcr_grades.includes(grade) ? rules.vcr_min_days : 1);
