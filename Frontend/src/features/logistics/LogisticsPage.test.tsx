// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import LogisticsPage from '@/app/logistics/page';
import { fakeBackend, openPage, savedPlan } from '@/features/plans/testApp';
import { order, planResult } from '@/features/plans/testPlans';

vi.mock('next/link', () => ({ default: ({ children, href }: { children: ReactNode; href: string }) => <a href={href}>{children}</a> }));
vi.mock('next/dynamic', () => ({ default: () => ({ routes, onSelect }: { routes: { id: string; tone: string }[]; onSelect: (id: string) => void }) => (
  <div data-testid="globe">{routes.map((r) => <button key={r.id} onClick={() => onSelect(r.id)}>{`${r.id}: ${r.tone}`}</button>)}</div>
) }));
Element.prototype.scrollIntoView = () => undefined;

const orders = [
  order({ order_no: 'SO-1', ship_to: '7001', due_date: '2026-12-12', ready_date: '2026-12-10' }),
  order({ order_no: 'SO-2', ship_to: '7002', due_date: '2026-12-12', ready_date: '2026-12-15', late_days: 3, status: 'late', open_tons: 40 }),
  order({ order_no: 'SO-3', ship_to: '7003', due_date: '2026-12-14', ready_date: '2026-12-14', open_tons: 20 }),
];
const kept = planResult([{ ...orders[0], ready_date: '2026-12-16', late_days: 4, status: 'late' }, orders[1], { ...orders[2], ready_date: null, late_days: null, status: 'not_covered' }]);
const lane = (ship_to: string, country: string, place: string | null, transit: number | null) => ({
  ship_to, country, place, incoterm: 'CIP', shipments: 5, tons: 500, last_month: '2026-08', transit_days: transit, transit_slow_days: transit && transit + 4, freight_usd_t: transit && 50,
});
const lanes = {
  home: 'TH', through: '2026-08', months: 24, port: { days: 6, slow_days: 10, shipments: 100 },
  lanes: [lane('7001', 'DE', 'Hamburg', 30), lane('7002', 'VN', 'Cat Lai', 3), lane('7003', 'TH', null, null)],
};

const { sent, answer } = fakeBackend({
  '/api/v1/plans/current': () => ({ plan: savedPlan, result: planResult(orders), problem: null }),
  '/api/v1/shipping/lanes': () => lanes,
  '/api/v1/optimize/evaluate': () => kept,
  '/api/v1/optimize': () => ({ ...planResult(orders), mode: 'cspat' }),
});

const open = () => openPage(<LogisticsPage />);
const region = (name: string) => screen.getByRole('region', { name });
const slide = (lever: string, label: string, value: number) =>
  fireEvent.change(within(region(lever)).getByRole('slider', { name: label }), { target: { value } });

describe('Logistics globe', () => {
  it('shows the ships of the chosen day and who waits too long already', async () => {
    open();
    await screen.findByRole('region', { name: 'Ships' });
    expect(region('Impact').textContent).toContain('In the current plan 1 of 3 orders arrive later than planned');
    expect(region('Deliveries').textContent).toContain('SO-2/10');
    expect(region('Deliveries').textContent).not.toContain('SO-1/10');
    fireEvent.change(screen.getByRole('slider', { name: 'Day' }), { target: { value: 9 } });         // 19 December
    expect(region('Ships').textContent).toContain('At sea on 19 Dec100 t1 shipment');
    expect(screen.getByTestId('globe').textContent).toMatch(/DE\/Hamburg: onTime.*VN\/Ho Chi Minh City: idle/);
  });

  it('delays the customers when their ships take longer, not the plant', async () => {
    open();
    await screen.findByRole('region', { name: 'Ships' });
    fireEvent.change(within(region('Ships to customers')).getByRole('combobox'), { target: { value: 'DE' } });
    slide('Ships to customers', 'Arrive later by', 7);
    expect(region('Impact').textContent).toContain('Ships to Germany take 7 more days');
    expect(region('Impact').textContent).toContain('For customers: 1 order arrives later than in the current plan, by 7 days on average. That is 100 t for Hamburg, Germany (1).');
    expect(region('Impact').textContent).not.toContain('At the factory');
    expect(sent['/api/v1/optimize/evaluate']).toBeUndefined();
  });

  it('follows a late butadiene cargo from the tanks to the customers', async () => {
    open();
    await screen.findByRole('region', { name: 'Ships' });
    slide('Butadiene deliveries', 'Comes later by', 10);
    await waitFor(() => expect(region('Impact').textContent).toContain('At the factory: 2 fewer orders on time'));
    expect(region('Impact').textContent).toContain('1 order arrives later than in the current plan, by 4 days on average, and 1 order is no longer made before the plan ends. Together 120 t');
    expect(within(region('Deliveries')).getAllByRole('row')).toHaveLength(3);                       // the heading and the two orders
    fireEvent.click(within(region('Impact')).getByRole('button', { name: 'Make a new plan' }));
    await waitFor(() => expect(region('Impact').textContent).toContain('At the factory: as many orders are on time as before.'));       // the new plan is on show
    expect(region('Impact').textContent).toContain('no order arrives later than in the current plan');
    fireEvent.click(screen.getByRole('radio', { name: 'Plan kept' }));
    expect(region('Impact').textContent).toContain('At the factory: 2 fewer orders on time');
  });

  it('shows one destination everywhere once it is chosen', async () => {
    open();
    await screen.findByRole('region', { name: 'Ships' });
    fireEvent.click(within(region('Impact')).getByRole('button', { name: 'Ho Chi Minh City, Vietnam' }));
    const panel = screen.getByRole('complementary', { name: 'Shipments' });
    expect(panel.textContent).toContain('1 order, 40 t. Usually 9 days from the factory gate, nine out of ten within 17. Freight about $50 a ton.');
    fireEvent.click(within(region('Deliveries')).getByRole('radio', { name: /^All/ }));
    expect(within(region('Deliveries')).getAllByRole('row')).toHaveLength(2);
    fireEvent.click(within(panel).getByRole('button', { name: 'Show every ship' }));
    expect(within(region('Deliveries')).getAllByRole('row')).toHaveLength(4);
  });

  it('says so when the destinations cannot be read', async () => {
    answer({ '/api/v1/shipping/lanes': () => new Response(JSON.stringify({ detail: 'No billing data' }), { status: 503 }) });
    open();
    expect((await screen.findByRole('alert')).textContent).toContain('No billing data');
  });
});
