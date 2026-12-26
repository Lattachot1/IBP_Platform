// Prices as chart rows, and what they mean for a month's sales. Pure functions.

import { joinRows, type ForecastRow } from '@/components/charts/forecastRows';
import type { OptimizeResult } from '@/features/optimize/types';
import type { ForecastCell } from '@/features/coverage/api';
import { atMonth, priceOf, type EconomicsCaseId } from '@/features/plans/figures';
import { monthOf } from '@/lib/dates';

import type { ButadieneForecast, Economics, PriceForecast, PriceHistoryMonth } from './api';

export function butadieneRows(history: { period: string; value: number }[], forecast: ButadieneForecast, monthsShown: number): ForecastRow[] {
  return joinRows(
    history.slice(-monthsShown).map((m) => ({ period: m.period, actual: m.value, forecast: null, band: null })),
    forecast.forecasts.map((m) => ({ period: monthOf(m.target_month), actual: null, forecast: m.p50, band: [m.p10, m.p90] })),
  );
}

export function priceRows(history: PriceHistoryMonth[], forecast: PriceForecast, monthsShown: number): ForecastRow[] {
  return joinRows(
    history.slice(-monthsShown).map((m) => ({ period: m.period, actual: m.fob_price, forecast: null, band: null, second: m.bd, secondForecast: null })),
    forecast.periods.map((period, i) => ({
      period, actual: null, forecast: forecast.forecast[i], band: [forecast.lower[i], forecast.upper[i]],
      second: null, secondForecast: forecast.bd_path[i] ?? null,
    })),
  );
}

export interface Sales {
  tons: number;
  revenue: number;
  /** USD of the butadiene in it */
  butadiene: number;
  margin: number;
}
export interface MonthSales extends Sales {
  month: string;
  groups: (Sales & { group: string })[];
}

const NOTHING: Sales = { tons: 0, revenue: 0, butadiene: 0, margin: 0 };
const plus = (a: Sales, b: Sales): Sales => ({
  tons: a.tons + b.tons, revenue: a.revenue + b.revenue, butadiene: a.butadiene + b.butadiene, margin: a.margin + b.margin,
});
export const total = (sales: Sales[]): Sales => sales.reduce(plus, NOTHING);

/** Expected sales per month: the demand forecast, at least the orders, at the forecast prices. */
export function salesByMonth(cells: ForecastCell[], economics: Economics, which: EconomicsCaseId, demandPct = 0): MonthSales[] {
  return economics.months.flatMap((month) => {
    const groups = cells.filter((cell) => monthOf(cell.month) === month).flatMap((cell) => {
      const tons = Math.max(cell.tons ?? 0, cell.ordered_tons) * (1 + demandPct / 100);
      const price = priceOf(economics, cell.group_code, month, which);
      if (!tons || price === null) return [];
      const butadiene = tons * economics.butadiene_per_ton * (atMonth(economics.cases[which]?.butadiene, month) ?? 0);
      return [{ group: cell.group_code, tons, revenue: tons * price, butadiene, margin: tons * price - butadiene }];
    });
    return groups.length ? [{ month, groups, ...total(groups) }] : [];
  });
}

/** The same sales, added up per product group. */
export function salesByGroup(months: MonthSales[]): (Sales & { group: string })[] {
  const groups = new Map<string, Sales>();
  for (const { group, ...sales } of months.flatMap((m) => m.groups)) groups.set(group, plus(groups.get(group) ?? NOTHING, sales));
  return Array.from(groups, ([group, sales]) => ({ group, ...sales }));
}

export interface ButadieneNeed {
  month: string;
  tons: number;
  cost: Record<'low' | 'base' | 'high', number>;
}

/** Butadiene a plan uses per month, and what it costs at the forecast prices. */
export function butadieneNeed(result: OptimizeResult, economics: Economics): ButadieneNeed[] {
  const made = new Map<string, number>();
  for (const day of result.days) {
    const tons = day.parts.reduce((sum, part) => sum + part.tons, 0);
    made.set(monthOf(day.iso), (made.get(monthOf(day.iso)) ?? 0) + tons);
  }
  return Array.from(made, ([month, rubber]) => {
    const tons = rubber * economics.butadiene_per_ton;
    const at = (which: 'low' | 'base' | 'high') => tons * (atMonth(economics.cases[which].butadiene, month) ?? 0);
    return { month, tons, cost: { low: at('low'), base: at('base'), high: at('high') } };
  });
}
