// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import OrdersPage from '@/app/orders/page';
import { DataStatusProvider } from '@/components/dataStatus';

import type { Coverage, ForecastCell, OrderCoverage } from './api';

vi.mock('next/navigation', () => ({ usePathname: () => '/orders' }));

const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);

const totals: Coverage = {
  orders: 5, open_tons: 1000, stock_tons: 300, qc_tons: 50, covered_tons: 250, to_produce_tons: 750,
  orders_to_produce: 3, late_orders: 1, late_tons: 40, first_due: '2026-12-14', produce_by: '2026-12-09',
};
const covered: Coverage = {
  orders: 1, open_tons: 100, stock_tons: 150, qc_tons: 0, covered_tons: 100, to_produce_tons: 0,
  orders_to_produce: 0, late_orders: 0, late_tons: 0, first_due: null, produce_by: null,
};
const coverage: OrderCoverage = {
  snapshot_date: '2026-12-09', start_date: '2026-12-10', qc_days: 5, totals, warnings: [],
  // the API lists groups and products by urgency; the page keeps the plant's own order for groups
  groups: [{ group: 'VCR412', ...totals }, { group: 'BR150', ...covered }],
  products: [
    { material_no: '990501', description: 'VCR-412 MOCK-A', group: 'VCR412', ...totals },
    { material_no: '990502', description: 'VCR-412 MOCK-B', group: 'VCR412', ...totals, first_due: '2026-12-20', produce_by: '2026-12-15' },
    { material_no: '990101', description: 'BR150 MOCK-A', group: 'BR150', ...covered },
  ],
};
const cells: ForecastCell[] = [
  { group_code: 'BR150', month: '2026-12-01', tons: 500, ordered_tons: 200 },
  { group_code: 'BR150', month: '2027-01-01', tons: null, ordered_tons: 80 },
];

function answer(overrides: Record<string, () => Response> = {}) {
  const answers: Record<string, () => Response> = {
    '/api/health': () => new Response(JSON.stringify({ planning_data: { source: 'client_files', snapshot_date: '2026-12-09' } })),
    '/api/v1/order-coverage': () => new Response(JSON.stringify(coverage)),
    '/api/v1/optimize/catalog': () => new Response(JSON.stringify({ groups: [
      { id: 'BR150', disp: 'BR150', slot: 1, products: [] }, { id: 'VCR412', disp: 'VCR-412', slot: 4, products: [] },
    ] })),
    '/api/v1/forecast-grid': () => new Response(JSON.stringify(cells)),
    ...overrides,
  };
  fetchMock.mockImplementation(async (url: string) => {
    const path = new URL(url).pathname;
    if (!answers[path]) throw new Error(`unexpected request: ${path}`);
    return answers[path]();
  });
}

beforeEach(() => answer());
afterEach(() => {
  cleanup();
  fetchMock.mockReset();
});

describe('Orders and stock', () => {
  it('shows what stock covers and what has to be produced', async () => {
    render(<OrdersPage />);
    const tile = (label: string) => screen.getByText(label).parentElement!.textContent;
    await screen.findByText('Open orders');
    expect(tile('Open orders')).toContain('1,000t5 orders still to ship');
    expect(tile('Covered by stock and QC')).toContain('250t25% of the open orders');
    expect(tile('Still to produce for orders')).toContain('750t3 orders, the first due 14 Dec 2026');
    expect(tile('Cannot ship on time')).toContain('1order40 t due before new output leaves QC (5 days)');
    expect(screen.getByText(/against the stock of 9 Dec 2026/)).toBeTruthy();
    expect(document.title).toBe('Orders and stock | UBE IBP Platform');
  });

  it('lists only products that need production, and marks what is too late already', async () => {
    render(<OrdersPage />);
    const table = (await screen.findByRole('heading', { name: 'Needed first' })).closest('section')!;
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('VCR-412 MOCK-A');
    expect(rows[0].textContent).toContain('Too late');          // produce by 9 Dec, the plan can start on 10 Dec
    expect(rows[1].textContent).not.toContain('Too late');
  });

  it('keeps the product groups in the order of the plant', async () => {
    render(<OrdersPage />);
    const table = (await screen.findByRole('heading', { name: 'Orders and stock by product group' })).closest('section')!;
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((row) => within(row).getAllByRole('cell')[0].textContent)).toEqual(['BR150', 'VCR-412']);
    expect(rows[0].textContent).toContain('100%');
  });

  it('adds the forecast that is not ordered yet to the orders of each month', async () => {
    render(<OrdersPage />);
    const card = (await screen.findByRole('heading', { name: 'Demand by month' })).closest('section')!;
    const months = within(card).getAllByRole('listitem').map((item) => item.textContent);
    expect(months).toEqual([
      'Dec 2026500 t200 t ordered, 300 t still expected',
      'Jan 202780 t80 t ordered, no forecast for this month',
    ]);
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/forecast-grid?start_month=2026-12&months=4'))).toBe(true);
  });

  it('says so when the quantities are only sample data', async () => {
    answer({ '/api/health': () => new Response(JSON.stringify({ planning_data: { source: 'sample' } })) });
    render(<DataStatusProvider><OrdersPage /></DataStatusProvider>);
    expect(await screen.findByText(/the quantities on this page are made up/)).toBeTruthy();
  });

  it('shows why it could not load', async () => {
    answer({ '/api/v1/order-coverage': () => new Response(JSON.stringify({ detail: 'Database unavailable' }), { status: 503 }) });
    render(<OrdersPage />);
    expect((await screen.findByRole('alert')).textContent).toContain('Database unavailable');
  });
});
