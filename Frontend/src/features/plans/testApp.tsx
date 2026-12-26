// The app around a page under test: a backend with made-up answers, and the providers the pages share.

import { cleanup, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, vi } from 'vitest';

import type { Campaign } from '@/features/optimize/manualPlan';
import { PlanSessionProvider } from '@/features/optimize/PlanSession';
import { ScenarioProvider } from '@/features/scenarios/ScenarioSession';

import type { PlanChoice } from './api';
import { CurrentPlanProvider } from './CurrentPlan';
import { economics, order, planResult } from './testPlans';

const late = { ready_date: '2026-12-26', late_days: 6, status: 'late' as const };
const orders = [order(), order({ order_no: 'SO-2', open_tons: 60 }), order({ order_no: 'SO-3', material_no: '990501', open_tons: 40 })];

/** The saved plan, the same schedule with two orders late, and a new plan with one of them saved. */
export const base = planResult(orders);
const twoLate = [{ ...orders[0], ...late }, { ...orders[1], ...late }, orders[2]];
export const kept = planResult(twoLate);
export const fresh = { ...planResult([{ ...orders[0], ...late }, orders[1], orders[2]]), mode: 'cspat' };
export const savedPlan = {
  plan_id: 7, name: 'December', note: null, draft: { campaigns: [{ grade: 'BR150', days: 4 }, { grade: 'VCR412', days: 6 }], cleanings: [], pair_plan: [] }, kpis: {}, current: true, saved_by: 'x', saved_at: '',
  request: {
    horizon_days: 10, start_date: '2026-12-10', objective: 'maximize_fulfilled', holidays: [], time_limit_s: 60,
    initial: { grade: 'BR150', remain_days: 2, rx12_age: 0, rx34_age: 0 }, use_planning_data: true,
  },
};

/** Every edit that names its schedule is possible and costs one order; a wish without a schedule is not possible. */
const judged = (body: unknown) => ({
  choices: (body as { choices: PlanChoice[] }).choices.map(({ campaigns }) => ({
    orders_on_time: 2, late_tons: 100, breaks: [],
    plans: campaigns ? [{ draft: { campaigns, cleanings: [], pair_plan: [] }, exact: true, days_changed: 1, orders_on_time: 2, late_tons: 100, total_tons: 0 }] : [],
  })),
});

type Answer = (body: unknown) => unknown;
const ANSWERS: Record<string, Answer> = {
  '/api/v1/plans/current': () => ({ plan: savedPlan, result: base, problem: null }),
  '/api/v1/optimize/catalog': () => ({
    groups: [
      { id: 'BR150', disp: 'BR150', slot: 1, products: [{ material_no: '990101', description: 'BR150 MOCK-A', min_stock_tons: 0 }] },
      { id: 'VCR412', disp: 'VCR-412', slot: 4, products: [{ material_no: '990501', description: 'VCR-412 MOCK-A', min_stock_tons: 0 }] },
    ],
    rules: {
      daily_tons: { BR150: 230, VCR412: 230 }, min_run_days: { BR150: 2, VCR412: 5 }, transitions: [['BR150', 'VCR412'], ['VCR412', 'BR150']],
      vcr_grades: ['VCR412'], vcr_min_days: 8, cleaning_days: 7, max_age_days: 60, qc_days: 5, butadiene_per_ton: 1,
    },
  }),
  '/api/v1/economics': () => economics(),
  '/api/v1/shipping/lanes': () => ({ home: 'TH', lanes: [{ ship_to: '7001', country: 'DE', place: 'HAMBURG' }] }),
  '/api/v1/optimize/evaluate': (body) => planResult(twoLate, {}, (body as { campaigns?: Campaign[] }).campaigns),
  '/api/v1/optimize/choices': judged,
  '/api/v1/optimize': () => fresh,
  '/api/v1/plans': () => ({ ...savedPlan, plan_id: 8 }),
};

/** Answers every request of a page, by path; `sent` keeps the bodies. Call it once at the top of a test file. */
export function fakeBackend(ofThisFile: Record<string, Answer> = {}) {
  const sent: Record<string, Record<string, unknown>[]> = {};
  let answers = ANSWERS;
  const answer = (changed: Record<string, Answer> = {}) => { answers = { ...ANSWERS, ...ofThisFile, ...changed }; };
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname;
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (body) (sent[path] ??= []).push(body);
    if (!answers[path]) throw new Error(`unexpected request: ${path}`);
    const reply = await answers[path](body);
    return reply instanceof Response ? reply : new Response(JSON.stringify(reply));
  });
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal('scrollTo', () => undefined);
  beforeEach(() => {
    Object.keys(sent).forEach((path) => delete sent[path]);
    window.localStorage.clear();
    answer();
  });
  afterEach(cleanup);
  return { sent, answer };
}

export const openPage = (page: ReactNode) => render(
  <CurrentPlanProvider><ScenarioProvider><PlanSessionProvider>{page}</PlanSessionProvider></ScenarioProvider></CurrentPlanProvider>,
);
