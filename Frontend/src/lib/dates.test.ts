import { describe, expect, it } from 'vitest';

import { addDays, addMonths, daysBetween, monthOf, monthsBetween, todayIso } from './dates';

describe('ISO day arithmetic', () => {
  it('crosses months and years', () => {
    expect(addDays('2026-12-28', 7)).toBe('2027-01-04');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
  });

  it('counts days in both directions', () => {
    expect(daysBetween('2026-12-10', '2027-01-31')).toBe(52);
    expect(daysBetween('2027-01-31', '2026-12-10')).toBe(-52);
  });

  it('counts calendar months', () => {
    expect(monthsBetween('2026-08', '2026-12-24')).toBe(4);
    expect(monthsBetween('2026-11', '2027-02')).toBe(3);
    expect(['2026-08', '2026-11', '2026-12'].map((month) => addMonths(month, 1))).toEqual(['2026-09', '2026-12', '2027-01']);
    expect(addMonths('2027-01', -13)).toBe('2025-12');
  });

  it('reads the month and the local day', () => {
    expect(monthOf('2026-12-09')).toBe('2026-12');
    expect(todayIso(new Date(2026, 11, 24, 23, 59))).toBe('2026-12-24');
  });
});
