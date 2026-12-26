// @vitest-environment jsdom
import { useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { BASE_FORM, buildRequest, type PlanForm } from '../planForm';
import { GRADES } from '../grades';
import { usePlanningDemand, type PlanningDemand } from '../usePlanningDemand';
import { DemandInputs } from './DemandInputs';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const rows = [
  { material_no: '990101', description: 'Product A', group_code: 'BR150', is_active: true, months: [
    { month: '2026-11-01', tons: 1200, ordered_tons: 1200, group_ordered_tons: 1920, forecast_share: 0.625 },
    { month: '2026-12-01', tons: 922.88, ordered_tons: 800, group_ordered_tons: 1240, forecast_share: 0.6 },
  ] },
  { material_no: '990102', description: 'Product B', group_code: 'BR150', is_active: true, months: [
    { month: '2026-11-01', tons: 720, ordered_tons: 720, group_ordered_tons: 1920, forecast_share: 0.375 },
    { month: '2026-12-01', tons: 521.92, ordered_tons: 440, group_ordered_tons: 1240, forecast_share: 0.4 },
  ] },
];
let latest: { form: PlanForm; demand: PlanningDemand };

function Harness() {
  const [form, setForm] = useState({ ...BASE_FORM, startDate: '2026-11-09', months: 2 });
  const demand = usePlanningDemand(form, setForm);
  latest = { form, demand };
  return <DemandInputs form={form} demand={demand} grades={GRADES} />;
}

describe('Monthly demand inputs', () => {
  it('starts with actual orders and loads forecast totals at or above the floor', async () => {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify(rows)));
    vi.stubGlobal('fetch', fetchMock);
    render(<Harness />);
    const november = await screen.findByLabelText('Demand Product A 2026-11') as HTMLInputElement;
    const december = screen.getByLabelText('Demand Product A 2026-12') as HTMLInputElement;

    await waitFor(() => expect(november.value).toBe('1200'));
    expect(december.value).toBe('800');
    expect(buildRequest(latest.form).monthly_product_demand).toEqual({});
    expect(screen.getByText(/the actual orders only/).textContent).toBe('3,160 t in 2 months: the actual orders only, shipped ones included.');

    fireEvent.click(screen.getByRole('radio', { name: 'Orders and forecast' }));
    await waitFor(() => expect(december.value).toBe('922.88'));
    expect(november.value).toBe('1200');
    expect(screen.getByText(/of forecast above them/).textContent).toBe('3,365 t in 2 months: 3,160 t of orders, shipped ones included, and 205 t of forecast above them.');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toContain('/api/v1/product-demand-grid?start_month=2026-11&months=2');

    fireEvent.change(december, { target: { value: '900' } });
    expect(latest.demand.invalid).toBe(false);
    expect(buildRequest(latest.form).monthly_product_demand?.['2026-12-01']).toEqual({ '990101': 900, '990102': 521.92 });
    fireEvent.change(december, { target: { value: '799' } });
    expect(latest.demand.invalid).toBe(true);
    expect(december.getAttribute('aria-invalid')).toBe('true');
    fireEvent.change(december, { target: { value: '' } });
    expect(latest.demand.invalid).toBe(false);
    expect(buildRequest(latest.form).monthly_product_demand?.['2026-12-01']).toEqual({ '990102': 521.92 });
    expect(fetchMock.mock.calls.every((call) => call[1]?.method === 'GET')).toBe(true);

    fireEvent.click(screen.getByRole('radio', { name: 'Orders only' }));
    expect(december.value).toBe('800');
    expect(buildRequest(latest.form).monthly_product_demand).toEqual({});
    expect(screen.getByText(/the actual orders only/)).toBeTruthy();
  });

  it('gives a month that comes into the plan its forecast too, once the forecast was added', async () => {
    const months = (url: string) => Number(new URL(url).searchParams.get('months'));
    vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(
      rows.map((row) => ({ ...row, months: row.months.slice(0, months(url)) })),
    ))));
    let setMonths: (count: number) => void = () => undefined;
    function Growing() {
      const [form, setForm] = useState({ ...BASE_FORM, startDate: '2026-11-09', months: 1 });
      setMonths = (count) => setForm((previous) => ({ ...previous, months: count }));
      const demand = usePlanningDemand(form, setForm);
      latest = { form, demand };
      return <DemandInputs form={form} demand={demand} grades={GRADES} />;
    }
    render(<Growing />);
    await waitFor(() => expect(latest.demand.loading).toBe(false));

    // orders only: a new month brings its orders, no forecast
    act(() => setMonths(2));
    await waitFor(() => expect(latest.demand.products[0]?.months).toHaveLength(2));
    expect(buildRequest(latest.form).monthly_product_demand).toEqual({});

    act(() => setMonths(1));
    await waitFor(() => expect(latest.demand.products[0]?.months).toHaveLength(1));
    fireEvent.click(screen.getByRole('radio', { name: 'Orders and forecast' }));
    await waitFor(() => expect(latest.form.withForecast).toBe(true));
    act(() => latest.demand.update('2026-11-01', '990101', '1300'));     // typed by hand: stays
    act(() => setMonths(2));
    await waitFor(() => expect(buildRequest(latest.form).monthly_product_demand).toEqual({
      '2026-11-01': { '990101': 1300 },
      '2026-12-01': { '990101': 922.88, '990102': 521.92 },
    }));
  });
});
