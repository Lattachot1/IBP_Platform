/** Saved plans (/api/v1/plans), the solver and the evaluator. */

import type { Draft } from '@/features/optimize/manualPlan';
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
