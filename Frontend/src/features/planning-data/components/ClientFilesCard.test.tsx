// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ClientFilesSummary } from '../types';
import { useClientFiles } from '../usePlanningData';
import { ClientFilesCard } from './ClientFilesCard';

const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);

afterEach(() => {
  cleanup();
  fetchMock.mockReset();
});

const summary: ClientFilesSummary = {
  snapshot_date: '2026-12-09',
  files: [{ name: 'Master_Product_TSL.xlsx', modified: '2026-12-24' }, { name: 'SQL_IBP.xlsx', modified: '2026-12-24' }],
  products: 3, stock_tons: 120.4, qc_lots: 1, qc_tons: 20, orders: 12, open_orders: 4, open_tons: 310.2, forecast_rows: 0,
  left_out: [{ area: 'Order', reason: 'the same row again', rows: 5, tons: 77.7, examples: ['1/10', '2/10', '3/10', '4/10', '5/10', '6/10'] }],
};
const changes = { products_added: 0, lots_released: 1, items_cancelled: 2, open_orders_not_in_file: 0 };

function Card({ onImported }: { onImported: () => void }) {
  return <ClientFilesCard state={useClientFiles(onImported)} />;
}

function backend(files: object) {
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => new Response(JSON.stringify(
    init?.method === 'POST' ? { ...summary, dry_run: url.endsWith('dry_run=true'), changes } : files,
  )));
}

describe('ClientFilesCard', () => {
  it('imports only after a check, and tells the page', async () => {
    backend({ available: true, needed: [], ...summary });
    const onImported = vi.fn();
    render(<Card onImported={onImported} />);
    const importButton = await screen.findByRole('button', { name: 'Import' }) as HTMLButtonElement;
    expect(importButton.disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Check files' }));
    expect((await screen.findByRole('status')).textContent).toContain('Nothing is changed yet');
    expect(screen.getByText('1 lot released from QC')).toBeTruthy();
    expect(screen.getByText(/2 order items cancelled/)).toBeTruthy();
    expect(onImported).not.toHaveBeenCalled();

    fireEvent.click(importButton);
    await waitFor(() => expect(onImported).toHaveBeenCalledOnce());
    expect(screen.getByRole('status').textContent).toContain('now matches the files');
    expect(importButton.disabled).toBe(true);        // the next import needs a new check
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST').map(([url]) => new URL(url).search))
      .toEqual(['?dry_run=true', '?dry_run=false']);
  });

  it('shows what the files hold and why rows were left out', async () => {
    backend({ available: true, needed: [], ...summary });
    render(<Card onImported={vi.fn()} />);
    expect((await screen.findByText(/Stock of 9 Dec 2026/)).textContent)
      .toBe('Stock of 9 Dec 2026: 120 t for 3 products, and 1 lot in QC with 20 t. 12 order items, of which 4 are open with 310 t. No sale forecast.');
    expect(screen.getByText('5 rows left out of the planning data: see why')).toBeTruthy();
    const row = within(screen.getByRole('table', { hidden: true })).getAllByRole('row', { hidden: true })[1];
    expect(row.textContent).toBe('Orderthe same row again5781/10, 2/10, 3/10, 4/10, 5/10, …');
  });

  it('says which files to add when there are none', async () => {
    backend({ available: false, needed: ['Master_Product_TSL.xlsx', 'SQL_IBP.xlsx'] });
    render(<Card onImported={vi.fn()} />);
    expect(await screen.findByText(/Put Master_Product_TSL.xlsx and SQL_IBP.xlsx in DemandModel\//)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Import' })).toBeNull();
  });

  it('shows the error of a failed check and keeps the import closed', async () => {
    backend({ available: true, needed: [], ...summary });
    render(<Card onImported={vi.fn()} />);
    const check = await screen.findByRole('button', { name: 'Check files' });
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ detail: 'SQL_IBP.xlsx: the sheet Inventory is missing' }), { status: 422 }));
    fireEvent.click(check);
    expect((await screen.findByRole('alert')).textContent).toContain('the sheet Inventory is missing');
    expect((screen.getByRole('button', { name: 'Import' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
