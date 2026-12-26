// Made-up answers of the forecast engine for tests.

import type { ForecastCell } from '@/features/coverage/api';

import type { ForecastResponse, GradeModel, HistoryResponse, ModelsResponse } from './api';

const model = (product_id: string, changes: Partial<GradeModel> = {}): GradeModel => ({
  product_id, champion: 'RF-abs-err', champion_long: 'TOP3-ENS', wape: 0.16, mase: 0.4, wape_long: 0.2, mase_long: 0.5,
  wape_h1: null, wape_h2: null, wape_h3: null, months: 80, avg_tons: 250, trained_through: '2026-08', interval_level_pct: 80, coverage_empirical: 0.9,
  ...changes,
});

export const models = [model('UBEPOL BR150'), model('UBEPOL VCR412', { champion: 'SeasonalNaive(m=12)', champion_long: null, wape: 0.3, wape_long: null })];
export const report: ModelsResponse = { trained_at: '2026-12-24T13:00:00Z', models };

export const history: HistoryResponse = {
  product_id: 'UBEPOL BR150', trained_through: '2026-08', avg_tons: 250, total_tons: 600,
  months: [{ period: '2026-06', tons: 100 }, { period: '2026-07', tons: 200 }, { period: '2026-08', tons: 300 }],
};

/** The forecast and the orders the plan is made with. */
export const planning: ForecastCell[] = [
  { group_code: 'BR150', month: '2026-12-01', tons: 150, ordered_tons: 90 },
  { group_code: 'BR150', month: '2027-01-01', tons: 260, ordered_tons: 20 },
  { group_code: 'BR150', month: '2027-02-01', tons: null, ordered_tons: 0 },
  { group_code: 'VCR412', month: '2026-12-01', tons: 999, ordered_tons: 999 },
];

const periods = ['2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02', '2027-03', '2027-04', '2027-05', '2027-06', '2027-07', '2027-08'];
const expected = periods.map((_, i) => 210 + i * 10);

export const forecast: ForecastResponse = {
  product_id: 'UBEPOL BR150', basis: 'billing', trained_through: '2026-08', horizon_months: 12, periods, baseline_tons: expected, forecast_tons: expected,
  lower_tons: expected.map((tons) => tons - 50), upper_tons: expected.map((tons) => tons + 50), total_forecast_tons: 0, demand_change_pct: 0, model_name: 'RF-abs-err',
  orders: null,
  interval: { level_pct: 80, method: 'test', coverage_empirical: 0.9 }, metrics: { wape: 0.16, mase: 0.4 },
};
