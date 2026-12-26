// The demand forecast as chart rows, as a table, and what it can be trusted with. Pure functions.

import { joinRows, type ForecastRow } from '@/components/charts/forecastRows';
import type { ForecastCell } from '@/features/coverage/api';
import { groupOfProduct } from '@/features/optimize/grades';
import { monthOf, todayIso } from '@/lib/dates';

import type { ForecastResponse, GradeModel, HistoryResponse } from './api';

/** The first months come from one model, the later ones from another (Backend/forecasting/service.py). */
export const SHORT_MONTHS = 3;

/** Billed months, then the forecast up to `horizon` months after the last of them. */
export function demandRows(history: HistoryResponse['months'], forecast: ForecastResponse, horizon: number, monthsShown: number): ForecastRow[] {
  return joinRows(
    history.slice(-monthsShown).map((m) => ({ period: m.period, actual: m.tons, forecast: null, band: null })),
    forecast.periods.slice(0, horizon).map((period, i) => ({
      period, actual: null, forecast: forecast.forecast_tons[i], band: [forecast.lower_tons[i], forecast.upper_tons[i]],
    })),
  );
}

export interface DemandMonth {
  month: string;
  low: number;
  expected: number;
  high: number;
  /** orders due in it, shipped ones included; null when they are not known */
  ordered: number | null;
  /** the monthly forecast the production plan is made with; null when there is none */
  planned: number | null;
}

/** The forecast from this month on, beside the orders and the forecast of the planning data.
 * The months before are over, only their billing is not in the file yet. */
export function monthsAhead(forecast: ForecastResponse, horizon: number, planning: ForecastCell[] | null, today = todayIso()): DemandMonth[] {
  const group = groupOfProduct(forecast.product_id);
  const cells = new Map((planning ?? []).filter((cell) => cell.group_code === group).map((cell) => [monthOf(cell.month), cell]));
  const months = forecast.periods.slice(0, horizon).map((month, i) => ({
    month, low: forecast.lower_tons[i], expected: forecast.forecast_tons[i], high: forecast.upper_tons[i],
    ordered: cells.get(month)?.ordered_tons ?? null, planned: cells.get(month)?.tons ?? null,
  }));
  const ahead = months.filter(({ month }) => month >= monthOf(today));
  return ahead.length ? ahead : months;
}

/** Whether the plan counts on less or more than the range the model gives. */
export function outsideRange({ planned, low, high }: DemandMonth): 'below' | 'above' | null {
  if (planned === null) return null;
  return planned < low ? 'below' : planned > high ? 'above' : null;
}

/** The model that forecasts the month so many months after the last billed one, with its average error. */
export function modelFor(model: GradeModel, monthsAfter: number): { name: string; wape: number | null } {
  return monthsAfter > SHORT_MONTHS && model.champion_long
    ? { name: model.champion_long, wape: model.wape_long ?? model.wape }
    : { name: model.champion, wape: model.wape };
}

const MODEL_NAMES: Record<string, string> = {
  'SeasonalNaive(m=12)': 'Same month last year',
  'Holt-Winters(ETS damped)': 'Holt-Winters',
  'GBR-median(lags+calendar)': 'Gradient boosting',
  'RF-abs-err': 'Random forest',
  'XGB-MAE': 'XGBoost',
  'TOP3-ENS': 'Mean of the best three',
};

export const modelName = (name: string) => MODEL_NAMES[name] ?? name.replace(/^(S?ARIMA)\(/, '$1 (');
