/** What a planner wants to know before anything else, read from a plan. Pure functions. */

import { daysBetween } from '@/lib/dates';

import { reactorDays } from '../designs/board';
import { productView, type ProductView } from '../designs/productView';
import { CLEAN_DAYS, PAIRS, campaignAt, campaignStarts, mainsFromResult, type Draft, type Pair } from '../manualPlan';
import type { PlanSession } from '../PlanSession';
import type { OptimizeResult, PlantRules } from '../types';

export interface RunFact {
  index: number;
  grade: string;
  /** first and last day, as day indexes */
  from: number;
  to: number;
}

export interface CleaningFact {
  pair: Pair;
  from: number;
  to: number;
  /** production days since the cleaning before */
  after: number;
}

/** Today as a day of the plan; null before and after it. */
export function dayOfPlan(result: OptimizeResult, today: string): number | null {
  const day = daysBetween(result.start_date, today);
  return day >= 0 && day < result.days.length ? day : null;
}

export function runFact(draft: Draft, index: number): RunFact | null {
  const run = draft.campaigns[index];
  if (!run) return null;
  const from = campaignStarts(draft)[index];
  return { index, grade: run.grade, from, to: from + run.days - 1 };
}

/** The run that is on, and the one after it. Before the plan starts: its first two. */
export function nowAndNext(draft: Draft, day: number | null): { now: RunFact | null; next: RunFact | null } {
  const index = campaignAt(draft, day ?? 0);
  return { now: runFact(draft, index), next: runFact(draft, index + 1) };
}

/** Every cleaning of the plan by its first day. */
export function cleaningsOf({ result, origin, rules }: { result: OptimizeResult; origin: PlanSession['origin']; rules: PlantRules | null }): CleaningFact[] {
  const length = rules?.cleaning_days ?? CLEAN_DAYS;
  const out: CleaningFact[] = [];
  PAIRS.forEach((pair, p) => {
    const first = (p ? origin?.request.initial.rx34_age : origin?.request.initial.rx12_age) ?? 0;
    const days = reactorDays(result, pair, first, length);
    days.forEach((d, i) => {
      if (d.status !== 'clean') return;
      const open = out[out.length - 1];
      if (open && open.pair === pair && open.to === i - 1 && open.to - open.from + 1 < length) open.to = i;
      else out.push({ pair, from: i, to: i, after: d.from });
    });
  });
  return out.sort((a, b) => a.from - b.from || a.pair.localeCompare(b.pair));
}

/** The cleaning that is on, or else the next one. */
export const nextCleaning = (cleanings: CleaningFact[], day: number | null) => cleanings.find((c) => c.to >= (day ?? 0)) ?? null;

/** RX3-4 is cleaned on the first day after VCR has run on all four reactors: nobody can move that. */
export function isFixed(cleaning: Pick<CleaningFact, 'pair' | 'from'>, result: OptimizeResult, rules: PlantRules | null): boolean {
  if (cleaning.pair !== 'RX3-4' || cleaning.from === 0) return false;
  const mains = mainsFromResult(result);
  const vcr = (day: number) => !!rules?.vcr_grades.includes(mains[day]);
  return vcr(cleaning.from - 1) && !vcr(cleaning.from);
}

/** First and last day on which orders of the product wait. */
export function waitingSpan(view: ProductView): { from: number; to: number } | null {
  const from = view.waiting.findIndex((tons) => tons > 0);
  if (from < 0) return null;
  let to = view.waiting.length - 1;
  while (view.waiting[to] <= 0) to -= 1;
  return { from, to };
}

export interface Low {
  day: number;
  tons: number;
}

/** The day with the least stock, from a day on. */
export function lowestStock(view: ProductView, from = 0): Low {
  let day = Math.min(from, view.stock.length - 1);
  for (let i = day; i < view.stock.length; i += 1) if (view.stock[i] < view.stock[day]) day = i;
  return { day, tons: view.stock[day] };
}

export interface WorstProduct {
  view: ProductView;
  span: { from: number; to: number };
}

/** The products with late orders, the most late tons first. */
export function worstProducts(result: OptimizeResult, groups: string[]): WorstProduct[] {
  return groups
    .map((group) => productView(result, group))
    .filter((view) => view.lateTons > 0.5)
    .sort((a, b) => b.lateTons - a.lateTons)
    .flatMap((view) => { const span = waitingSpan(view); return span ? [{ view, span }] : []; });
}
