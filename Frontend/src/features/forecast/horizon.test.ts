import { describe, expect, it } from 'vitest';

import { HORIZON_MAX, defaultHorizon, leastHorizon } from './horizon';

const today = '2026-12-24';

describe('defaultHorizon', () => {
  it.each([
    ['billing up to last month: three months past today', '2026-11', 4],
    ['billing that ended four months ago', '2026-08', 7],
    ['no more than the forecast can give', '2025-12', HORIZON_MAX],
    ['never less than three months', '2027-02', 3],
  ])('%s', (_, trainedThrough, months) => {
    expect(defaultHorizon(trainedThrough, today)).toBe(months);
  });
});

describe('leastHorizon', () => {
  it.each([
    ['reaches this month', '2026-08', 4],
    ['one month when the billing is up to date', '2026-12', 1],
    ['leaves something to choose when the billing is old', '2025-06', HORIZON_MAX - 1],
  ])('%s', (_, trainedThrough, months) => {
    expect(leastHorizon(trainedThrough, today)).toBe(months);
  });
});
