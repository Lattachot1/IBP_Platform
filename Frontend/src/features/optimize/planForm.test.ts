import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  BASE_FORM, MONTHS_MAX, MONTHS_MIN, buildRequest, defaultStartIso, demandError, formFromRequest, formKey,
  monthHorizonDays, monthStartIso, nextMondayIso, planEndIso, type PlanForm,
} from './planForm';

afterEach(() => {
  vi.useRealTimers();
});

describe('buildRequest', () => {
  it('maps every form field to the OptimizeRequest body', () => {
    expect(buildRequest({ ...BASE_FORM, startDate: '2026-11-09' })).toEqual({
      horizon_days: 53,          // Nov 9 through Dec 31 (2 calendar months)
      start_date: '2026-11-09',
      objective: 'maximize_fulfilled',
      holidays: [],
      time_limit_s: 60,
      initial: { grade: 'BR150', remain_days: 2, rx12_age: 54, rx34_age: 0 },
      use_planning_data: true,
      monthly_product_demand: {},
    });
  });

  it('starts on the next Monday when the start date is blank', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-05T09:00:00'));
    const body = buildRequest(BASE_FORM);
    expect(body.start_date).toBe('2026-11-09');
    expect(body.horizon_days).toBe(53);
  });

  it('sends only explicit demand totals for the selected months', () => {
    const body = buildRequest({
      ...BASE_FORM,
      months: 2,
      startDate: '2026-11-09',
      monthlyDemand: {
        '2026-11-01': { '400003-ST,WS': '1920.4', '990102': '' },
        '2026-12-01': { '990401': '0' },
        '2027-01-01': { '400003-ST,WS': '2500' },
      },
    });
    expect(body.monthly_product_demand).toEqual({
      '2026-11-01': { '400003-ST,WS': 1920.4 },
      '2026-12-01': { '990401': 0 },
    });
  });

  it('accepts a blank as the order total and rejects values below the floor', () => {
    expect(demandError('', 120)).toBeNull();
    expect(demandError('120', 120)).toBeNull();
    expect(demandError('119.99', 120)).toContain('below actual orders');
    expect(demandError('Infinity', 0)).toContain('non-negative');
  });

  it('clamps to the ranges the backend accepts (no 422 from the page)', () => {
    const body = buildRequest({
      ...BASE_FORM,
      months: 99,
      startDate: '2026-11-09',
      timeLimitS: 1,
      remainDays: -3,
      rx12Age: 900,
      rx34Age: Number.NaN,
    });
    expect(body.horizon_days).toBe(monthHorizonDays('2026-11-09', MONTHS_MAX));
    expect(body.time_limit_s).toBe(5);
    expect(body.initial).toEqual({ grade: 'BR150', remain_days: 0, rx12_age: 365, rx34_age: 0 });
  });

  it('keeps one month when MONTHS_MIN is requested, however short it is', () => {
    const body = buildRequest({ ...BASE_FORM, months: MONTHS_MIN, startDate: '2026-11-09' });
    expect(body.horizon_days).toBe(monthHorizonDays('2026-11-09', 1));
    expect(body.horizon_days).toBeGreaterThanOrEqual(7);
  });

  it('drops blank holiday rows', () => {
    const body = buildRequest({
      ...BASE_FORM,
      holidays: ['2026-12-05', '', '2026-12-10'],
    });
    expect(body.holidays).toEqual(['2026-12-05', '2026-12-10']);
  });

  it('keeps the key order stable (the page compares requests as JSON strings)', () => {
    const month = '2026-11-01';
    const form = { ...BASE_FORM, startDate: month };
    const a = JSON.stringify(buildRequest({ ...form, monthlyDemand: { [month]: { '990601': '900', '400003-ST,WS': '500' } } }));
    const b = JSON.stringify(buildRequest({ ...form, monthlyDemand: { [month]: { '400003-ST,WS': '500', '990601': '900' } } }));
    expect(a).toBe(b);
  });
});

describe('monthHorizonDays / monthStartIso', () => {
  it.each([
    ['mid-month start counts only the days left of the first month', '2026-11-23', 3, 70],   // through 2027-01-31
    ['a month boundary is exact', '2026-12-01', 2, 62],                                      // Dec + Jan
    ['leap February is 29 days', '2028-01-05', 2, 56],                                       // through 2028-02-29
  ])('%s', (_, start, months, expected) => {
    expect(monthHorizonDays(start, months)).toBe(expected);
  });

  it('shifts months across the year boundary', () => {
    expect(monthStartIso('2026-11-23', 3)).toBe('2027-02-01');
    expect(monthStartIso('2026-11-23', 0)).toBe('2026-11-01');
  });
});

describe('planEndIso', () => {
  it('ends the plan on the last day of its last month', () => {
    expect(planEndIso({ ...BASE_FORM, startDate: '2026-12-10', months: 1 })).toBe('2026-12-31');
    expect(planEndIso({ ...BASE_FORM, startDate: '2026-12-10', months: 3 })).toBe('2027-02-28');
  });
});

describe('defaultStartIso', () => {
  // Thursday 24 Dec 2026: the next Monday is 28 Dec
  it.each([
    ['no stock report: next Monday', null, '2026-12-28'],
    ['a recent report: next Monday', '2026-12-22', '2026-12-28'],
    ['a report of exactly a week on Monday still counts', '2026-12-21', '2026-12-28'],
    ['an older report: the day after it, where its stock is still true', '2026-12-09', '2026-12-10'],
  ])('%s', (_, stockDate, expected) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-24T09:00:00'));
    expect(defaultStartIso(stockDate)).toBe(expected);
  });
});

describe('nextMondayIso', () => {
  it.each([
    ['a Monday never starts the plan today', '2026-11-02T09:00:00', '2026-11-09'],
    ['a Sunday starts tomorrow', '2026-11-08T09:00:00', '2026-11-09'],
    ['a Saturday starts in two days', '2026-11-07T23:30:00', '2026-11-09'],
  ])('%s', (_, now, expected) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(now));
    expect(nextMondayIso()).toBe(expected);
  });
});

describe('formFromRequest', () => {
  const form: PlanForm = {
    ...BASE_FORM, startDate: '2026-12-10', months: 2, objective: 'balance', holidays: ['2026-12-31'],
    initGrade: 'BR150L', remainDays: 1, rx12Age: 12, rx34Age: 7, timeLimitS: 90, withForecast: true,
    monthlyDemand: { '2026-12-01': { '990101': '120.5' }, '2027-01-01': { '990101': '80' } },
  };

  it('gives the form a plan was made with', () => {
    expect(formFromRequest(buildRequest(form))).toEqual(form);
  });

  it('knows a plan for the orders only', () => {
    const ordersOnly = formFromRequest(buildRequest({ ...form, monthlyDemand: {}, withForecast: false }));
    expect(ordersOnly.withForecast).toBe(false);
    expect(ordersOnly.monthlyDemand).toEqual({});
  });

  it('has the same key as long as nothing in the request changes', () => {
    expect(formKey(formFromRequest(buildRequest(form)))).toBe(formKey(form));
    expect(formKey({ ...form, months: 3 })).not.toBe(formKey(form));
    expect(formKey({ ...form, timeLimitS: 120 })).toBe(formKey(form));         // a longer search is for the same plan
  });
});
