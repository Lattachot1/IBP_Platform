import { describe, expect, it } from 'vitest';

import { demandRows, modelFor, modelName, monthsAhead, outsideRange } from './outlook';
import { forecast, history, models, planning } from './testForecast';

describe('demandRows', () => {
  it('starts the forecast on the last billed month', () => {
    const rows = demandRows(history.months, forecast, 2, 2);
    expect(rows).toEqual([
      { period: '2026-07', actual: 200, forecast: null, band: null },
      { period: '2026-08', actual: 300, forecast: 300, band: [300, 300], secondForecast: null },
      { period: '2026-09', actual: null, forecast: 210, band: [160, 260] },
      { period: '2026-10', actual: null, forecast: 220, band: [170, 270] },
    ]);
  });
});

describe('monthsAhead', () => {
  it('leaves out the months that are over', () => {
    expect(monthsAhead(forecast, 5, planning, '2026-12-24')).toEqual([
      { month: '2026-12', low: 190, expected: 240, high: 290, ordered: 90, planned: 150 },
      { month: '2027-01', low: 200, expected: 250, high: 300, ordered: 20, planned: 260 },
    ]);
  });

  it('shows every month when the forecast ends before today', () => {
    expect(monthsAhead(forecast, 2, planning, '2026-12-24').map((m) => m.month)).toEqual(['2026-09', '2026-10']);
  });

  it('works without planning data', () => {
    expect(monthsAhead(forecast, 4, null, '2026-12-24')).toEqual([{ month: '2026-12', low: 190, expected: 240, high: 290, ordered: null, planned: null }]);
  });

  it('tells when the plan counts on less or more than the range', () => {
    const [december, january] = monthsAhead(forecast, 5, planning, '2026-12-24');
    expect([outsideRange(december), outsideRange(january), outsideRange({ ...january, planned: 301 }), outsideRange({ ...january, planned: null })])
      .toEqual(['below', null, 'above', null]);
  });
});

describe('the model behind a month', () => {
  it('changes after three months', () => {
    expect(modelFor(models[0], 3)).toEqual({ name: 'RF-abs-err', wape: 0.16 });
    expect(modelFor(models[0], 4)).toEqual({ name: 'TOP3-ENS', wape: 0.2 });
    expect(modelFor({ ...models[0], champion_long: null }, 4)).toEqual({ name: 'RF-abs-err', wape: 0.16 });
  });

  it('is named in plain words', () => {
    expect(['RF-abs-err', 'SeasonalNaive(m=12)', 'ARIMA(1,1,1)', 'SARIMA(1,0,1)(1,1,1,12)', 'Croston'].map(modelName)).toEqual([
      'Random forest', 'Same month last year', 'ARIMA (1,1,1)', 'SARIMA (1,0,1)(1,1,1,12)', 'Croston',
    ]);
  });
});
