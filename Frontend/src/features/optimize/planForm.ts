// Inputs of the /optimize page and the exact request body they become
// (POST /api/v1/optimize). Pure functions - no React.

import { addDays, monthOf } from '@/lib/dates';
import { clamp } from '@/lib/format';
import { STALE_STOCK_DAYS } from '@/lib/stockAge';

import type { PlanChanges, PlanRequest } from './types';

// Bounds mirror OptimizeRequest in Backend/optimization/schemas.py so the
// page never sends a request the backend would reject with 422.
export const HORIZON_MIN = 7;
export const HORIZON_MAX = 190;          // fits 6 calendar months from any day
export const MONTHS_MIN = 1;
export const MONTHS_MAX = 6;
export const TIME_LIMIT_MIN = 5;
export const TIME_LIMIT_MAX = 300;

/** ISO month start -> material number -> editable demand total in tons. */
export type MonthlyDemand = Record<string, Record<string, string>>;

/** The inputs the planner can edit. */
export interface PlanForm {
  /** calendar months the plan spans; the horizon always ends on a month end */
  months: number;
  startDate: string;     // ISO date; '' lets the backend pick next Monday
  objective: string;
  holidays: string[];    // ISO dates; blank rows are dropped when sending
  initGrade: string;
  remainDays: number;
  rx12Age: number;
  rx34Age: number;
  timeLimitS: number;
  monthlyDemand: MonthlyDemand;
  /** the forecast was added to the orders: months that come into the plan later get theirs too */
  withForecast: boolean;
  /** what the plan assumes on top of the planning data, when it was made for a scenario */
  changes: PlanChanges | null;
}

// Changeover penalty per objective (tons-equivalent per changeover day),
// see OBJ_CHANGEOVER_PENALTY in Backend/optimization/engine.py.
export const OBJECTIVES = [
  { id: 'maximize_fulfilled', label: 'Maximize fulfilled demand', penalty: 2 },
  { id: 'balance', label: 'Balance', penalty: 60 },
  { id: 'minimize_changeover', label: 'Minimize changeovers', penalty: 400 },
];

export const BASE_FORM: PlanForm = {
  months: 2,             // three months of real orders need about three times the time limit below
  startDate: '',
  objective: 'maximize_fulfilled',
  holidays: [],
  initGrade: 'BR150',
  remainDays: 2,
  rx12Age: 54,
  rx34Age: 0,
  timeLimitS: 60,
  monthlyDemand: {},
  withForecast: false,
  changes: null,
};

export function toIso(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** Same rule as engine._next_monday: today is never the start day. */
export function nextMondayIso(): string {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  const ahead = (1 - d.getDay() + 7) % 7 || 7;
  d.setDate(d.getDate() + ahead);
  return toIso(d);
}

/** The start date the form opens with: next Monday, or the day after the
 * stock report when that report would be too old by Monday. */
export function defaultStartIso(stockDate: string | null): string {
  const monday = nextMondayIso();
  return stockDate && addDays(stockDate, STALE_STOCK_DAYS) < monday ? addDays(stockDate, 1) : monday;
}

/** The start the plan actually uses: the picked date, else the next Monday. */
export function planStartIso(f: PlanForm): string {
  return f.startDate || nextMondayIso();
}

/** First-of-month ISO `count` months from `startIso`'s month (count 0 = same month). */
export function monthStartIso(startIso: string, count: number): string {
  const year = Number(startIso.slice(0, 4));
  const month = Number(startIso.slice(5, 7));
  const total = month - 1 + count;
  return `${year + Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}-01`;
}

/** The last day of the plan: its horizon always ends on a month end. */
export function planEndIso(f: PlanForm): string {
  return addDays(monthStartIso(planStartIso(f), f.months), -1);
}

/** Days from `startIso` through the last day of a `months`-month span
 * (2026-11-23 + 3 months runs through 2027-01-31 = 70 days). Noon on both
 * ends keeps any timezone offset out of the arithmetic. */
export function monthHorizonDays(startIso: string, months: number): number {
  const start = Date.parse(`${startIso}T12:00:00Z`);
  const afterLastMonth = Date.parse(`${monthStartIso(startIso, months)}T12:00:00Z`);
  return Math.round((afterLastMonth - start) / 86_400_000);
}

export function demandMonths(f: PlanForm): string[] {
  const start = planStartIso(f);
  return Array.from({ length: clamp(f.months, MONTHS_MIN, MONTHS_MAX) }, (_, i) => monthStartIso(start, i));
}

export function demandError(raw: string, floor: number): string | null {
  if (raw.trim() === '') return null;
  const tons = Number(raw);
  if (!Number.isFinite(tons) || tons < 0) return 'Enter a non-negative number of tons.';
  if (tons < floor - 1e-9) return 'Demand is below actual orders.';
  return null;
}

/** The exact JSON body for POST /api/v1/optimize (stable key order). */
export function buildRequest(f: PlanForm): PlanRequest {
  const monthlyDemand: Record<string, Record<string, number>> = {};
  const months = demandMonths(f);
  const start = planStartIso(f);
  for (const month of months) {
    const values = Object.entries(f.monthlyDemand[month] ?? {})
      .filter(([, value]) => value.trim() !== '')
      .sort(([material], [otherMaterial]) => material.localeCompare(otherMaterial));
    if (values.length) {
      monthlyDemand[month] = Object.fromEntries(values.map(([material, value]) => [material, Number(value)]));
    }
  }
  return {
    horizon_days: clamp(monthHorizonDays(start, months.length), HORIZON_MIN, HORIZON_MAX),
    start_date: start,
    objective: f.objective,
    holidays: f.holidays.filter(Boolean),
    time_limit_s: clamp(f.timeLimitS, TIME_LIMIT_MIN, TIME_LIMIT_MAX),
    initial: {
      grade: f.initGrade,
      remain_days: clamp(f.remainDays, 0, HORIZON_MAX),
      rx12_age: clamp(f.rx12Age, 0, 365),
      rx34_age: clamp(f.rx34Age, 0, 365),
    },
    use_planning_data: true,
    monthly_product_demand: monthlyDemand,
    ...(f.changes ? { changes: f.changes } : {}),
  };
}

/** The inputs a saved plan was made with, back in the form. */
export function formFromRequest(request: PlanRequest): PlanForm {
  const start = request.start_date;
  const [firstYear, firstMonth] = start.split('-').map(Number);
  const [lastYear, lastMonth] = monthOf(addDays(start, request.horizon_days - 1)).split('-').map(Number);
  const demand = request.monthly_product_demand ?? {};
  const withForecast = Object.values(demand).some((tons) => Object.keys(tons).length > 0);
  const form = {
    ...BASE_FORM,
    months: clamp((lastYear - firstYear) * 12 + lastMonth - firstMonth + 1, MONTHS_MIN, MONTHS_MAX),
    startDate: start,
    objective: request.objective,
    holidays: request.holidays,
    initGrade: request.initial.grade,
    remainDays: request.initial.remain_days,
    rx12Age: request.initial.rx12_age,
    rx34Age: request.initial.rx34_age,
    timeLimitS: request.time_limit_s,
    withForecast,
    changes: request.changes ?? null,
  };
  // every month of the plan: one whose forecast stays below the orders is not in the request, and has nothing to add
  const monthlyDemand = Object.fromEntries((withForecast ? demandMonths(form) : []).map((month) => [
    month, Object.fromEntries(Object.entries(demand[month] ?? {}).map(([material, tons]) => [material, String(tons)])),
  ]));
  return { ...form, monthlyDemand };
}

/** Two forms with the same key ask for the same plan, however long the search may take. */
export const formKey = (f: PlanForm) => JSON.stringify(buildRequest({ ...f, timeLimitS: BASE_FORM.timeLimitS }));
