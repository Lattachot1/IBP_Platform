import { describe, expect, it } from 'vitest';

import type { ForecastCell } from './api';
import { demandByMonth } from './demand';

const cell = (group_code: string, month: string, tons: number | null, ordered_tons: number): ForecastCell =>
  ({ group_code, month, tons, ordered_tons });

describe('demandByMonth', () => {
  it('counts the forecast above the orders group by group', () => {
    // BR150 is ordered beyond its forecast: that does not eat into the forecast of BR150L
    expect(demandByMonth([
      cell('BR150', '2026-12-01', 1000, 1200),
      cell('BR150L', '2026-12-01', 900, 300),
    ])).toEqual([{ month: '2026-12-01', ordered: 1500, notOrdered: 600, hasForecast: true }]);
  });

  it('keeps the orders of a month without a forecast, in the order of the months', () => {
    expect(demandByMonth([
      cell('BR150', '2027-01-01', null, 250),
      cell('BR150', '2026-12-01', 100, 0),
    ])).toEqual([
      { month: '2026-12-01', ordered: 0, notOrdered: 100, hasForecast: true },
      { month: '2027-01-01', ordered: 250, notOrdered: 0, hasForecast: false },
    ]);
  });
});
