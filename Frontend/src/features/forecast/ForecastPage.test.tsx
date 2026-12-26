// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ForecastPage from '@/app/forecast/page';

import { forecast, history, planning, report } from './testForecast';

vi.mock('next/navigation', () => ({ usePathname: () => '/forecast' }));

const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);
const answers = { models: () => new Response(JSON.stringify(report)) };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T09:00:00') });
  answers.models = () => new Response(JSON.stringify(report));
  fetchMock.mockImplementation(async (url: string) => {
    const { pathname, searchParams } = new URL(url);
    const product = searchParams.get('product_id');
    if (pathname === '/api/v1/models') return answers.models();
    if (pathname === '/api/v1/history') return new Response(JSON.stringify({ ...history, product_id: product }));
    if (pathname === '/api/v1/forecast-grid') return new Response(JSON.stringify(planning));
    if (pathname === '/api/v1/forecast') return new Response(JSON.stringify({ ...forecast, product_id: product }));
    throw new Error(`unexpected request: ${pathname}`);
  });
});
afterEach(() => {
  cleanup();
  fetchMock.mockReset();
  vi.useRealTimers();
});

const cells = (name: string) => within(screen.getByRole('region', { name })).getAllByRole('row').slice(1)
  .map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent));

describe('Demand forecast', () => {
  it('shows the months from now on, beside the orders and the forecast of the plan', async () => {
    render(<ForecastPage />);
    await screen.findByRole('heading', { name: 'BR150, tons per month' });
    await waitFor(() => expect(cells('Forecast per month')).toEqual([
      ['Dec 2026', '240190 to 290', '90', '150below the range'], ['Jan 2027', '250200 to 300', '20', '260'],
      ['Feb 2027', '260210 to 310', '0', '-'], ['Mar 2027', '270220 to 320', '-', '-'],
    ]));
    const figures = screen.getByRole('region', { name: 'Forecast in figures' }).textContent;
    expect(figures).toContain('Expected, Dec 2026 to Mar 20271,020t255 t in an average month');
    expect(figures).toContain('Already ordered110t11% of what is expected');
    expect(figures).toContain('20.0%of demandOn past months, 4 to 12 months ahead');        // Dec is the fourth month after the last billed one
    expect(screen.getByText(/The billing file ends 4 months ago/)).toBeTruthy();
  });

  it('reaches further without asking the backend again', async () => {
    render(<ForecastPage />);
    await screen.findByRole('heading', { name: 'BR150, tons per month' });
    const asked = fetchMock.mock.calls.length;
    const slider = screen.getByRole('slider', { name: 'Forecast up to' });
    expect([slider.getAttribute('min'), slider.getAttribute('aria-valuetext')]).toEqual(['4', 'Mar 2027']);
    fireEvent.change(slider, { target: { value: '12' } });
    expect(cells('Forecast per month')).toHaveLength(9);
    expect(fetchMock.mock.calls).toHaveLength(asked);
  });

  it('switches to another product group', async () => {
    render(<ForecastPage />);
    fireEvent.click(await screen.findByRole('radio', { name: 'VCR-412' }));
    await screen.findByRole('heading', { name: 'VCR-412, tons per month' });
    expect(cells('How good are these forecasts?')[1]).toEqual(['VCR-412', '30.0%Same month last year', '30.0%Same month last year', '90%']);
  });

  it('says what is missing, and tries again', async () => {
    answers.models = () => new Response(JSON.stringify({ detail: 'Forecast engine unavailable' }), { status: 503 });
    render(<ForecastPage />);
    expect((await screen.findByRole('alert')).textContent).toContain('Forecast engine unavailable');
    answers.models = () => new Response(JSON.stringify(report));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(await screen.findByRole('heading', { name: 'BR150, tons per month' })).toBeTruthy();
  });
});
