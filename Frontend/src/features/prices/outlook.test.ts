import { describe, expect, it } from 'vitest';

import type { ForecastCell } from '@/features/coverage/api';
import { economics, planResult } from '@/features/plans/testPlans';

import type { ButadieneForecast, PriceForecast } from './api';
import { butadieneNeed, butadieneRows, priceRows, salesByGroup, salesByMonth, total } from './outlook';

const cell = (group_code: string, month: string, tons: number | null, ordered_tons = 0): ForecastCell => ({ group_code, month, tons, ordered_tons });

describe('chart rows', () => {
  it('starts the butadiene forecast on the last known month', () => {
    const history = [{ period: '2026-06', value: 900 }, { period: '2026-07', value: 950 }, { period: '2026-08', value: 1000 }];
    const forecast = { forecasts: [{ target_month: '2026-09-30', horizon: 1, p10: 800, p50: 1010, p90: 1300 }] } as ButadieneForecast;
    expect(butadieneRows(history, forecast, 2)).toEqual([
      { period: '2026-07', actual: 950, forecast: null, band: null },
      { period: '2026-08', actual: 1000, forecast: 1000, band: [1000, 1000], secondForecast: null },
      { period: '2026-09', actual: null, forecast: 1010, band: [800, 1300] },
    ]);
  });

  it('puts butadiene beside the selling price, known and assumed', () => {
    const forecast = { periods: ['2026-09'], forecast: [2100], lower: [1900], upper: [2300], bd_path: [1010] } as PriceForecast;
    const [known, ahead] = priceRows([{ period: '2026-08', fob_price: 2000, qty: 5, bd: 1000 }], forecast, 12);
    expect(known).toMatchObject({ actual: 2000, forecast: 2000, second: 1000, secondForecast: 1000 });
    expect(ahead).toEqual({ period: '2026-09', actual: null, forecast: 2100, band: [1900, 2300], second: null, secondForecast: 1010 });
  });
});

describe('expected sales', () => {
  const cells = [cell('BR150', '2026-12-01', 100, 40), cell('VCR412', '2026-12-01', 10, 50), cell('BR150', '2027-01-01', 200), cell('BR150', '2027-05-01', 999)];

  it('counts the forecast, at least the orders, in the months with a price', () => {
    const months = salesByMonth(cells, economics(), 'base');
    expect(months.map((m) => [m.month, m.tons])).toEqual([['2026-12', 150], ['2027-01', 200]]);
    expect(months[0].revenue).toBe(100 * 2000 + 50 * 3000);
    expect(months[0].margin).toBe(100 * 1000 + 50 * 2000);
    expect(total(months).margin).toBe(400_000);
  });

  it('follows the butadiene case and the demand change', () => {
    expect(total(salesByMonth(cells, economics(), 'high')).margin).toBe(100 * 500 + 50 * 1500 + 200 * 500);
    expect(total(salesByMonth(cells, economics(), 'base', 10)).tons).toBeCloseTo(385);
  });

  it('adds up per product group', () => {
    const groups = salesByGroup(salesByMonth(cells, economics(), 'base'));
    expect(groups.map((g) => [g.group, g.tons])).toEqual([['BR150', 300], ['VCR412', 50]]);
  });
});

it('prices the butadiene a plan needs per month', () => {
  const [december] = butadieneNeed(planResult(), economics({ butadiene_per_ton: 0.9 }));
  const made = planResult().kpis.total_tons;
  expect(december.month).toBe('2026-12');
  expect(december.tons).toBeCloseTo(made * 0.9);
  expect(december.cost.high).toBeCloseTo(made * 0.9 * 1500);
});
