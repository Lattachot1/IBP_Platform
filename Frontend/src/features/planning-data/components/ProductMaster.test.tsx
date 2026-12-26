// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { API_BASE_URL } from '@/lib/apiClient';

import type { Product } from '../types';
import type { PlanningViewsState, ProductMasterState } from '../usePlanningData';
import { ProductMaster } from './ProductMaster';

const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);

afterEach(() => {
  cleanup();
  fetchMock.mockReset();
});

const product = (material_no: string, group_code: string, overrides: Partial<Product> = {}): Product => ({
  material_no,
  description: `UBEPOL ${material_no}`,
  group_code,
  min_stock_tons: 100,
  is_active: true,
  updated_at: '2026-11-05T08:00:00Z',
  updated_by: 'sample data',
  ...overrides,
});

const views = (overrides: Partial<PlanningViewsState> = {}): PlanningViewsState => ({
  stock: { snapshot_date: '2026-11-06', loaded_at: null, loaded_by: 'sample data',
    rows: [{ material_no: '990101', on_hand_tons: 90 }], adjustments: [] },
  lots: [{ lot_no: 'L1', material_no: '990101', tons: 40, produced_date: '2026-11-01', release_date: '2026-11-06', status: 'in_qc' }],
  orders: [{ order_no: 'SO1', item_no: 1, material_no: '990101', tons: 300, shipped_tons: 100, open_tons: 200, due_date: '2026-11-12', status: 'open', ship_to: '50629' }],
  forecasts: [{ group_code: 'BR150', forecast_month: '2026-12-01', source: 'manual', tons: 2600, updated_by: 'Planner A' }],
  loading: false,
  error: null,
  refresh: vi.fn().mockResolvedValue(undefined),
  setStockAdjustment: vi.fn().mockResolvedValue(null),
  saveSalesOrder: vi.fn().mockResolvedValue(null),
  ...overrides,
});

function renderMaster(viewOverrides: Partial<PlanningViewsState> = {}, masterOverrides: Partial<ProductMasterState> = {}) {
  const master: ProductMasterState = {
    products: [product('990101', 'BR150'), product('990104', 'BR150', { is_active: false }), product('990501', 'VCR412')],
    groups: [{ id: 'BR150', disp: 'BR150', slot: 1 }, { id: 'VCR412', disp: 'VCR-412', slot: 4 }],
    loading: false,
    error: null,
    busy: null,
    refresh: vi.fn(),
    save: vi.fn().mockResolvedValue(null),
    add: vi.fn().mockResolvedValue(null),
    ...masterOverrides,
  };
  render(<ProductMaster master={master} views={views(viewOverrides)} />);
  return master;
}

const row = (material: string) => screen.getByText(material).closest('tr') as HTMLElement;

describe('ProductMaster', () => {
  it('lists products with their group name and status', () => {
    renderMaster();
    expect(screen.getByText(/2 active of 3\./)).toBeTruthy();
    expect(within(row('990501')).getByText('VCR-412')).toBeTruthy();
    expect(within(row('990104')).getByText('Inactive')).toBeTruthy();
  });

  it('summarises the planning data in the card subtitle', () => {
    renderMaster();
    expect(screen.getByText(/Stock of 6 Nov 2026/)).toBeTruthy();
  });

  it('filters by group and hides inactive products', () => {
    renderMaster();
    fireEvent.change(screen.getByLabelText('Filter by group'), { target: { value: 'BR150' } });
    expect(screen.queryByText('990501')).toBeNull();
    fireEvent.click(screen.getByLabelText('Show inactive'));
    expect(screen.queryByText('990104')).toBeNull();
    expect(screen.getByText('990101')).toBeTruthy();
  });

  it('shows on hand next to minimum stock and marks a shortage', () => {
    renderMaster();
    expect(within(row('990101')).getByText('90').className).toContain('text-rose-600');
    expect(within(row('990101')).getByText('100')).toBeTruthy();
  });

  it('hand-enters the stock adjustment in the row editor and saves it on Save', async () => {
    const setStockAdjustment = vi.fn().mockResolvedValue(null);
    renderMaster({ setStockAdjustment });
    fireEvent.click(within(row('990101')).getByText('Edit'));
    const input = screen.getByLabelText('Stock adjust of 990101') as HTMLInputElement;
    expect(input.value).toBe('');                          // no adjustment yet: the dash shows
    fireEvent.change(input, { target: { value: '120' } });
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(setStockAdjustment).toHaveBeenCalledWith('990101', 120));
  });

  it('marks an active adjustment and keeps the imported stock visible', () => {
    renderMaster({ stock: { snapshot_date: '2026-11-06', loaded_at: null, loaded_by: 'sample data',
      rows: [{ material_no: '990101', on_hand_tons: 90 }],
      adjustments: [{ material_no: '990101', adjust_tons: 150, updated_at: null, updated_by: 'planner' }] } });
    expect(screen.getByText(/replaces it in the plan \(1 active\)/)).toBeTruthy();
    expect(within(row('990101')).getByText('90')).toBeTruthy();       // the import stays visible
    expect(within(row('990101')).getByText('150').className).toContain('font-bold');   // the adjustment wins
  });

  it('keeps the editor open with the error for invalid tons and Cancel discards', async () => {
    const setStockAdjustment = vi.fn();
    renderMaster({ setStockAdjustment });
    fireEvent.click(within(row('990101')).getByText('Edit'));
    const input = screen.getByLabelText('Stock adjust of 990101');
    fireEvent.change(input, { target: { value: '-5' } });
    fireEvent.click(screen.getByText('Save'));
    expect((await screen.findByRole('alert')).textContent).toContain('Stock adjust must be a number of tons');
    expect(setStockAdjustment).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Cancel'));
    expect(screen.queryByLabelText('Stock adjust of 990101')).toBeNull();
  });

  it('clears the adjustment back to the imported value', async () => {
    const setStockAdjustment = vi.fn().mockResolvedValue(null);
    renderMaster({ stock: { snapshot_date: '2026-11-06', loaded_at: null, loaded_by: 'sample data',
      rows: [{ material_no: '990101', on_hand_tons: 90 }],
      adjustments: [{ material_no: '990101', adjust_tons: 150, updated_at: null, updated_by: 'planner' }] },
      setStockAdjustment });
    fireEvent.click(within(row('990101')).getByText('Edit'));
    const input = screen.getByLabelText('Stock adjust of 990101') as HTMLInputElement;
    expect(input.value).toBe('150');                       // pre-filled with the current adjustment
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(setStockAdjustment).toHaveBeenCalledWith('990101', null));
  });

  it('hand-enters stock even when no snapshot has been imported', async () => {
    const setStockAdjustment = vi.fn().mockResolvedValue(null);
    renderMaster({ stock: { snapshot_date: null, loaded_at: null, loaded_by: null, rows: [], adjustments: [] },
      setStockAdjustment });
    fireEvent.click(within(row('990101')).getByText('Edit'));
    fireEvent.change(screen.getByLabelText('Stock adjust of 990101'), { target: { value: '120' } });
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(setStockAdjustment).toHaveBeenCalledWith('990101', 120));
  });

  it('shows a dash for products without planning data', () => {
    renderMaster({ stock: { snapshot_date: null, loaded_at: null, loaded_by: null, rows: [], adjustments: [] }, lots: [], orders: [] });
    expect(within(row('990501')).getAllByText('—').length).toBe(4);
  });

  it('sums open orders with the earliest due date', () => {
    renderMaster({ orders: [
      { order_no: 'SO1', item_no: 1, material_no: '990101', tons: 300, shipped_tons: 100, open_tons: 200, due_date: '2026-11-12', status: 'open', ship_to: '50629' },
      { order_no: 'SO2', item_no: 1, material_no: '990101', tons: 100, shipped_tons: 0, open_tons: 100, due_date: '2026-11-30', status: 'open', ship_to: null },
      { order_no: 'SO3', item_no: 1, material_no: '990101', tons: 50, shipped_tons: 50, open_tons: 0, due_date: '2026-11-10', status: 'closed', ship_to: null },
    ] });
    expect(within(row('990101')).getByText('300')).toBeTruthy();
    expect(within(row('990101')).getByText('next due 12 Nov 2026')).toBeTruthy();
  });

  it('edits an existing order item and submits only changed fields', async () => {
    const saveSalesOrder = vi.fn().mockResolvedValue(null);
    renderMaster({ saveSalesOrder });
    fireEvent.click(within(row('990101')).getByRole('button', { name: 'Details of 990101' }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit sales order SO1/1' }));
    expect(screen.getByText('100 t already shipped')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Due date'), { target: { value: '2026-12-15' } });
    fireEvent.change(screen.getByLabelText('Ship-to code'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save order' }));
    await waitFor(() => expect(saveSalesOrder).toHaveBeenCalledWith('SO1', 1, {
      due_date: '2026-12-15', ship_to: null,
    }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save order' })).toBeNull());
  });

  it('expands a row into its QC lots, sales orders and group forecast', () => {
    renderMaster();
    expect(screen.queryByText('L1')).toBeNull();
    fireEvent.click(within(row('990101')).getByRole('button', { name: 'Details of 990101' }));
    expect(screen.getByText('L1')).toBeTruthy();
    expect(screen.getByText('SO1/1')).toBeTruthy();
    expect(screen.getByText('50629')).toBeTruthy();          // the ship-to code, not a name
    expect(screen.getByText('Monthly forecast of the whole BR150 group')).toBeTruthy();
    expect(screen.getByText('Manual, counts before the engine')).toBeTruthy();
    expect(screen.getByText(/Last change: sample data/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Details of 990101' }));
    expect(screen.queryByText('L1')).toBeNull();
  });

  it('deactivates and reactivates instead of deleting', () => {
    const master = renderMaster();
    fireEvent.click(within(row('990101')).getByRole('button', { name: 'Deactivate' }));
    expect(master.save).toHaveBeenCalledWith('990101', { is_active: false });
    fireEvent.click(within(row('990104')).getByRole('button', { name: 'Reactivate' }));
    expect(master.save).toHaveBeenCalledWith('990104', { is_active: true });
  });

  it('saves only the fields that changed', async () => {
    const master = renderMaster();
    fireEvent.click(within(row('990101')).getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Minimum stock of 990101'), { target: { value: '250.5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(master.save).toHaveBeenCalledWith('990101', { min_stock_tons: 250.5 }));
  });

  it('rejects a bad minimum before calling the backend', () => {
    const master = renderMaster();
    fireEvent.click(within(row('990101')).getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Minimum stock of 990101'), { target: { value: '-5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('alert').textContent).toContain('0 or more');
    expect(master.save).not.toHaveBeenCalled();
  });

  it('shows the backend error of a failed save on the row', async () => {
    renderMaster({}, { save: vi.fn().mockResolvedValue('Database unavailable: product NOT changed') });
    fireEvent.click(within(row('990101')).getByRole('button', { name: 'Deactivate' }));
    expect((await screen.findByRole('alert')).textContent).toContain('NOT changed');
  });

  it('adds a product', async () => {
    const master = renderMaster();
    fireEvent.click(screen.getByRole('button', { name: /Add product/ }));
    fireEvent.change(screen.getByLabelText('Material number'), { target: { value: '990777' } });
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'UBEPOL NEW' } });
    fireEvent.change(screen.getByLabelText('New product group'), { target: { value: 'VCR412' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Add product' }).at(-1) as HTMLElement);
    await waitFor(() => expect(master.add).toHaveBeenCalledWith({
      material_no: '990777', description: 'UBEPOL NEW', group_code: 'VCR412', min_stock_tons: 0 }));
  });

  it('shows a load error instead of rows', () => {
    renderMaster({}, { error: 'cannot reach the backend at http://localhost:8080', products: [] });
    expect(screen.getByText(/Could not load the product master: cannot reach the backend/)).toBeTruthy();
  });

  it('updates the forecast from the engine and reloads the table', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({
      status: 'published', rows: 20, groups: ['BR150', 'VCR412'], first_month: '2026-11', last_month: '2027-08',
      skipped_grades: ['UBEPOL BR150GN'], inserted: 20, updated: 0 }), { status: 200 }));
    const refresh = vi.fn().mockResolvedValue(undefined);
    renderMaster({ refresh });
    fireEvent.click(screen.getByRole('button', { name: /Update from forecast engine/ }));
    const note = await screen.findByRole('status');
    expect(note.textContent).toBe('From the forecast engine: 20 monthly forecasts for BR150, VCR412, Nov 2026 to Aug 2027; 20 new, 0 updated. Not a plant group: UBEPOL BR150GN.');
    expect(fetchMock.mock.calls[0][0]).toBe(`${API_BASE_URL}/api/v1/forecasts/from-engine`);
    expect(refresh).toHaveBeenCalled();
  });

  it('explains when the engine is not trained', async () => {
    renderMaster();
    fetchMock.mockResolvedValue(new Response(JSON.stringify({
      detail: 'Forecast engine unavailable (billing data or ML libraries missing)' }), { status: 503 }));
    fireEvent.click(screen.getByRole('button', { name: /Update from forecast engine/ }));
    expect((await screen.findByRole('alert')).textContent).toContain('Forecast engine unavailable');
  });

  it('imports the Sale forecast as manual rows and reloads the table', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({
      status: 'published', rows: 14, groups: ['BR150', 'BR150LGN'], first_month: '2026-11', last_month: '2027-12',
      months_in_file: 24, skipped_segments: ['BR150GN (GPS) CT'], inserted: 14, updated: 0 }), { status: 200 }));
    const refresh = vi.fn().mockResolvedValue(undefined);
    renderMaster({ refresh });
    fireEvent.click(screen.getByRole('button', { name: /Update from Sale forecast/ }));
    const note = await screen.findByRole('status');
    expect(note.textContent).toBe('From the Sale forecast: 14 monthly forecasts for BR150, BR150LGN, Nov 2026 to Dec 2027; 14 new, 0 updated. Not a plant group: BR150GN (GPS) CT.');
    expect(fetchMock.mock.calls[0][0]).toBe(`${API_BASE_URL}/api/v1/forecasts/from-sale-forecast`);
    expect(refresh).toHaveBeenCalled();
  });

  /** whether the given materials appear in this order across the table body */
  const trOrder = (materials: string[]) => {
    const trs = materials.map((m) => screen.getByText(m).closest('tr') as HTMLElement);
    return trs.every((tr, i) => i === 0 || trs[i - 1].compareDocumentPosition(tr) & Node.DOCUMENT_POSITION_FOLLOWING);
  };

  it('searches material and description and shows the row counter', () => {
    renderMaster();
    expect(screen.getByText('3 of 3 shown')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Search material or description'), { target: { value: '9905' } });
    expect(screen.getByText('1 of 3 shown')).toBeTruthy();
    expect(screen.queryByText('990101')).toBeNull();
    expect(screen.getByText('990501')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Search material or description'), { target: { value: 'UBEPOL 990104' } });
    expect(screen.getByText('990104')).toBeTruthy();
    expect(screen.queryByText('990501')).toBeNull();
  });

  it('sorts by a column, flips on the second click and resets on the third', () => {
    renderMaster();
    fireEvent.click(screen.getByRole('button', { name: 'Material' }));
    expect(screen.getByText('Material').closest('th')?.getAttribute('aria-sort')).toBe('ascending');
    fireEvent.click(screen.getByRole('button', { name: 'Material' }));
    expect(trOrder(['990501', '990104', '990101'])).toBe(true);
    expect(screen.getByText('Material').closest('th')?.getAttribute('aria-sort')).toBe('descending');
    fireEvent.click(screen.getByRole('button', { name: 'Material' }));
    expect(trOrder(['990101', '990104', '990501'])).toBe(true);   // the default group order again
    expect(screen.getByText('Material').closest('th')?.getAttribute('aria-sort')).toBeNull();
  });

  it('sorts stock by the effective value and keeps products without figures last', () => {
    renderMaster({
      stock: { snapshot_date: '2026-11-06', loaded_at: null, loaded_by: 'sample data',
        rows: [{ material_no: '990101', on_hand_tons: 90 }],
        adjustments: [{ material_no: '990501', adjust_tons: 150, updated_at: null, updated_by: 'planner' }] },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Stock (t)' }));
    expect(trOrder(['990101', '990501', '990104'])).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Stock (t)' }));
    expect(trOrder(['990501', '990101', '990104'])).toBe(true);   // 990104 (no figure) still last
  });

  it('filters to products whose effective stock is below their minimum', () => {
    renderMaster({
      stock: { snapshot_date: '2026-11-06', loaded_at: null, loaded_by: 'sample data',
        rows: [{ material_no: '990101', on_hand_tons: 90 }, { material_no: '990104', on_hand_tons: 200 }],
        adjustments: [] },
    });
    fireEvent.click(screen.getByLabelText('Below minimum only'));
    expect(screen.getByText('990101')).toBeTruthy();
    expect(screen.queryByText('990104')).toBeNull();   // 200 above its 100 minimum
    expect(screen.queryByText('990501')).toBeNull();   // no stock figure at all
    expect(screen.getByText('1 of 3 shown')).toBeTruthy();
  });

  it('orders the expanded order list by the earliest due date', () => {
    renderMaster({ orders: [
      { order_no: 'SO2', item_no: 1, material_no: '990101', tons: 100, shipped_tons: 0, open_tons: 100, due_date: '2026-11-30', status: 'open', ship_to: null },
      { order_no: 'SO1', item_no: 1, material_no: '990101', tons: 300, shipped_tons: 100, open_tons: 200, due_date: '2026-11-12', status: 'open', ship_to: null },
    ] });
    fireEvent.click(within(row('990101')).getByRole('button', { name: 'Details of 990101' }));
    const cells = screen.getAllByText(/SO[12]\/1/).map((el) => el.textContent);
    expect(cells).toEqual(['SO1/1', 'SO2/1']);   // due date order, not import order
    expect(screen.getByText('Sales orders, 2 of 2 open')).toBeTruthy();
  });
});
