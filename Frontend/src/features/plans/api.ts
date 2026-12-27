/** Saved plans (/api/v1/plans), the solver and the evaluator. */

import type { Campaign, Draft, Pair } from '@/features/optimize/manualPlan';
import type { OptimizeResult, PlanChanges, PlanRequest, PlanningKpis } from '@/features/optimize/types';
import { deleteJson, getJson, postJson } from '@/lib/apiClient';

export interface SavedPlan {
  plan_id: number;
  name: string;
  note: string | null;
  request: PlanRequest;
  draft: Draft;
  /** the figures on the day it was saved */
  kpis: { total_tons: number; changeover_days: number; conflicts: number } & Partial<PlanningKpis>;
  current: boolean;
  saved_by: string;
  saved_at: string;
}

/** A saved plan with its figures worked out from today's stock and orders. */
export interface OpenPlan {
  plan: SavedPlan | null;
  result: OptimizeResult | null;
  /** why there are no figures */
  problem: string | null;
}

export interface PlanToSave {
  name: string;
  note?: string;
  request: PlanRequest;
  draft: Draft;
  /** also make it the plan every page works from */
  current: boolean;
}

/** The solver may use its whole time limit; the rest is for reading the data and the reply. */
const SOLVE_MARGIN_MS = 60_000;

export const getCurrentPlan = () => getJson<OpenPlan>('/api/v1/plans/current');
export const openPlan = (id: number) => getJson<OpenPlan>(`/api/v1/plans/${id}`);
export const listPlans = () => getJson<SavedPlan[]>('/api/v1/plans');
export const savePlan = (plan: PlanToSave) => postJson<SavedPlan>('/api/v1/plans', plan);
export const makePlanCurrent = (id: number) => postJson<SavedPlan>(`/api/v1/plans/${id}/current`, {});
export const deletePlan = (id: number) => deleteJson<void>(`/api/v1/plans/${id}`);

/** Let the solver make a new plan. It starts from a known schedule of the same days, so its answer is never worse. */
export function solvePlan(request: PlanRequest, known: Pick<SavedPlan, 'request' | 'draft'> | null) {
  const sameDays = known && known.request.start_date === request.start_date && known.request.horizon_days === request.horizon_days;
  return postJson<OptimizeResult>('/api/v1/optimize', { ...request, start_from: sameDays ? known.draft.campaigns : null },
    { timeoutMs: request.time_limit_s * 1000 + SOLVE_MARGIN_MS });
}

export interface EvaluateOptions {
  changes?: PlanChanges;
  /** place the cleanings and choose the running reactors for the campaigns of the draft */
  arrange?: boolean;
}

/** What a given schedule achieves, without the solver (about 0.1 s). */
export const evaluatePlan = (request: PlanRequest, draft: Draft, { changes, arrange = false }: EvaluateOptions = {}) =>
  postJson<OptimizeResult>('/api/v1/optimize/evaluate', {
    ...request, ...draft, arrange_reactors: arrange, changes: changes ?? request.changes ?? null,
  });

/** A run the planner wants: a grade on these days (day indexes, both included). */
export interface WishedRun {
  grade: string;
  first: number;
  last: number;
  /** it may lie this many days earlier or later */
  slide?: number;
  /** it may have started before `first`, or go on after `last` */
  earlier?: boolean;
  later?: boolean;
  /** what may follow it; without it, anything the rules allow */
  then?: string[];
  /** it moves: its first day in the plan on screen. It leaves the days it has */
  was?: number;
}

/** A run the planner has set, with its days in the plan on screen, and what about it was set. */
export interface HeldRun {
  grade: string;
  first: number;
  last: number;
  /** its first day */
  start?: boolean;
  /** it does not get shorter, or longer */
  least?: boolean;
  most?: boolean;
  /** these days make the product, wherever the run begins and ends */
  there?: boolean;
}

export interface PlanChoice {
  /** the schedule as the planner would make it; without it, the plan on screen with the run in `keep` */
  campaigns?: Campaign[];
  keep?: WishedRun;
  /** runs the planner has set before, in that order: the plans leave them as they are where the rules allow it */
  held?: HeldRun[];
  /** by itself: the plan on screen, with the cleaning that starts on `was` started on another day */
  cleaning?: { pair: Pair; was: number; start: number };
}

/** A plan that keeps every plant rule. */
export interface ReadyPlan {
  draft: Draft;
  /** it is the choice itself; else other runs had to give way */
  exact: boolean;
  days_changed: number;
  orders_on_time: number;
  late_tons: number;
  total_tons: number;
  /** places in the list of `held` runs that this plan does not leave as they were set */
  undoes?: number[];
}

export interface ChoiceAnswer {
  /** the choice as it is, and the rules it breaks */
  orders_on_time: number;
  late_tons: number;
  breaks: string[];
  /** the best for the orders first, the fewest changes last; none: no plan with it keeps the rules */
  plans: ReadyPlan[];
}

export interface ChoicesQuestion {
  /** the plan on screen */
  draft: Draft;
  /** the plan to stay close to where a choice has to give way */
  before: Campaign[];
  /** the days before it are over */
  first_day: number;
  /** plans for each choice */
  most: number;
  /** time for each choice to look for a plan that is better for the orders */
  seconds: number;
  choices: PlanChoice[];
}

/** What edits would do before they are made, and the plans closest to them that keep the plant rules. */
export const judgeChoices = (request: PlanRequest, { draft, ...question }: ChoicesQuestion) =>
  postJson<{ choices: ChoiceAnswer[] }>('/api/v1/optimize/choices', { ...request, ...draft, ...question, changes: request.changes ?? null });
