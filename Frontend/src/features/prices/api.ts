/** Butadiene and selling prices, plan economics (Backend/api/prices.py). */

import { getJson } from '@/lib/apiClient';

/** The butadiene price path: P10, P50 or P90 of the forecast. */
export type PriceCase = 'low' | 'base' | 'high';
export const PRICE_CASES: { id: PriceCase; label: string; hint: string }[] = [
  { id: 'low', label: 'Low', hint: 'P10: one month in ten is cheaper' },
  { id: 'base', label: 'Expected', hint: 'P50: the middle of the forecast' },
  { id: 'high', label: 'High', hint: 'P90: one month in ten is dearer' },
];

type ByMonth = Record<string, number>;

export interface EconomicsCase {
  /** USD per ton of butadiene */
  butadiene: ByMonth;
  /** plant group -> month -> USD per ton of rubber */
  price: Record<string, ByMonth>;
}

/** GET /api/v1/economics */
export interface Economics {
  months: string[];
  /** the last month with a known butadiene price */
  last_month: string;
  last_butadiene: number;
  /** tons of butadiene per ton of rubber */
  butadiene_per_ton: number;
  bd_change_pct: number;
  /** 'changed' only with a bd_change_pct: the base path moved by it */
  cases: Record<PriceCase, EconomicsCase> & { changed?: EconomicsCase };
  /** groups without a price model: their last price is held */
  held_prices: Record<string, { price: number; month: string }>;
}

export const getEconomics = (bdChangePct = 0) =>
  getJson<Economics>(`/api/v1/economics${bdChangePct ? `?bd_change_pct=${bdChangePct}` : ''}`);

// ---------------------------------------------------------------- butadiene

export interface ButadieneMonth {
  target_month: string;
  horizon: number;
  p10: number;
  p50: number;
  p90: number;
}

export interface ButadieneForecast {
  forecast_origin: string;
  model_name: string;
  unit: string;
  validation_mae: number;
  validation_mae_holdout: number | null;
  naive_mae: number;
  /** share of the hold-out months that fell between P10 and P90 */
  coverage_p10_p90_holdout: number | null;
  last_value: number;
  last_month: string;
  forecasts: ButadieneMonth[];
}

export interface ButadieneModel {
  model: string;
  champion: boolean;
  mae: number;
  mae_holdout: number | null;
  mae_h1: number;
  mae_h2: number;
  mae_h3: number;
  mae_h4: number;
}

export const getButadieneForecast = (months = 6) =>
  getJson<ButadieneForecast>(`/api/v1/raw-material-price/forecast?horizon_months=${months}`);
export const getButadieneHistory = () =>
  getJson<{ last_month: string; months: { period: string; value: number }[] }>('/api/v1/raw-material-price/history');
export const getButadieneModels = () =>
  getJson<{ champion: string; models: ButadieneModel[]; protocol: { backtest: string; selection: string } }>('/api/v1/raw-material-price/models');

// ------------------------------------------------------------ selling price

export interface PriceModel {
  product_id: string;
  champion: string;
  mape: number;
  mape_holdout: number | null;
  naive_mape: number;
  naive_mape_holdout: number | null;
  months: number;
  avg_price: number;
  last_price: number;
  trained_through: string;
  interval_level_pct: number;
  /** share of the hold-out months inside the band */
  coverage_empirical: number | null;
}

export interface PriceForecast {
  product_id: string;
  trained_through: string;
  bd_scenario: 'flat' | PriceCase;
  bd_last: number;
  periods: string[];
  bd_path: number[];
  forecast: number[];
  lower: number[];
  upper: number[];
  model_name: string;
  interval: { level_pct: number; coverage_empirical: number | null };
}

export interface PriceHistoryMonth {
  period: string;
  fob_price: number | null;
  qty: number | null;
  bd: number | null;
}

export const getPriceModels = () =>
  getJson<{ target: string; bd_last_month: string; models: PriceModel[] }>('/api/v1/price/models');
export const getPriceHistory = (grade: string) =>
  getJson<{ product_id: string; months: PriceHistoryMonth[]; last_price: number }>(`/api/v1/price/history?product_id=${encodeURIComponent(grade)}`);
export const getPriceForecast = (grade: string, scenario: 'flat' | PriceCase, months = 6) =>
  getJson<PriceForecast>(`/api/v1/price/forecast?product_id=${encodeURIComponent(grade)}&horizon_months=${months}&bd_scenario=${scenario}`);
