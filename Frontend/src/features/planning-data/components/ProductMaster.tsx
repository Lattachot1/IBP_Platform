import { Fragment, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, ChevronUp, Plus, RefreshCw, Search } from 'lucide-react';

import { GroupName } from '@/components/ui/GroupName';
import { describeFailure } from '@/lib/apiClient';
import { formatDay, formatMonth, formatNumber, formatRounded, plural } from '@/lib/format';

import { publishEngineForecast, publishSaleForecast } from '../api';
import { applyFilterSort, byNeed, figuresOf, nextSort } from '../productTable';
import type { ProductSort, ProductSortColumn } from '../productTable';
import type { Product, ProductGroup, SalesOrder } from '../types';
import { Status } from './Status';
import { SalesOrderEditor } from './SalesOrderEditor';
import type { PlanningViewsState, ProductMasterState } from '../usePlanningData';

const input = 'field px-2 py-1 text-[13px]';
const th = 'py-2 px-3 font-medium';
const td = 'py-1.5 px-3';
const orderTons = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });

interface Draft {
  description: string;
  group_code: string;
  min_stock_tons: string;
  adjust_tons: string;   // '' = no hand adjustment (the imported value is used)
}

const draftOf = (p: Product, adjust: number | null): Draft => ({
  description: p.description,
  group_code: p.group_code,
  min_stock_tons: String(p.min_stock_tons),
  adjust_tons: adjust === null ? '' : String(adjust),
});

/** Tons typed by the planner (minimum stock, stock adjustment), or an error text. */
function parseTons(text: string, label: string): number | string {
  const value = Number(text);
  if (text.trim() === '' || !Number.isFinite(value) || value < 0) return `${label} must be a number of tons, 0 or more`;
  return value;
}

function GroupSelect({ groups, value, onChange, label }: {
  groups: ProductGroup[]; value: string; onChange: (v: string) => void; label: string;
}) {
  return (
    <select aria-label={label} className={input} value={value} onChange={(e) => onChange(e.target.value)}>
      {groups.map((g) => (
        <option key={g.id} value={g.id}>{g.disp}</option>
      ))}
    </select>
  );
}

function AddProductForm({ master, onDone }: { master: ProductMasterState; onDone: () => void }) {
  const [draft, setDraft] = useState({ material_no: '', description: '', group_code: master.groups[0]?.id ?? '', min_stock_tons: '0' });
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    const minimum = parseTons(draft.min_stock_tons, 'Minimum stock');
    if (typeof minimum === 'string') return setError(minimum);
    if (!draft.material_no.trim() || !draft.description.trim()) return setError('Material number and description are required');
    const failure = await master.add({ ...draft, min_stock_tons: minimum });
    if (failure) setError(failure);
    else onDone();
  };

  return (
    <div className="flex flex-wrap items-end gap-3 border-b border-slate-200 bg-ube-50 px-5 py-4 text-xs">
      <label>
        <span className="field-label">Material number</span>
        <input className={input} value={draft.material_no} onChange={(e) => setDraft({ ...draft, material_no: e.target.value })} />
      </label>
      <label className="min-w-[12rem] flex-1">
        <span className="field-label">Description</span>
        <input className={`${input} w-full`} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
      </label>
      <label>
        <span className="field-label">Group</span>
        <GroupSelect label="New product group" groups={master.groups} value={draft.group_code}
          onChange={(v) => setDraft({ ...draft, group_code: v })} />
      </label>
      <label>
        <span className="field-label">Min stock (t)</span>
        <input className={`${input} w-24 text-right`} inputMode="decimal" value={draft.min_stock_tons}
          onChange={(e) => setDraft({ ...draft, min_stock_tons: e.target.value })} />
      </label>
      <button type="button" className="btn btn-sm btn-primary" disabled={master.busy === 'new'} onClick={() => void submit()}>
        {master.busy === 'new' ? 'Adding…' : 'Add product'}
      </button>
      <button type="button" className="btn btn-sm" onClick={onDone}>Cancel</button>
      {error && <p role="alert" className="w-full text-sm text-rose-700">{error}</p>}
    </div>
  );
}

/** A small table inside an expanded row; scrollable so long lists stay compact. */
function MiniTable({ caption, head, children, empty }: {
  caption: string; head: React.ReactNode; children: React.ReactNode[]; empty: string;
}) {
  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
      <h3 className="border-b border-slate-200 px-3 py-2 text-[13px] font-semibold text-slate-900">{caption}</h3>
      <div className="max-h-56 overflow-auto">
        <table className="w-full text-left text-xs text-slate-700">
          <thead className="border-b border-slate-100 bg-slate-50 text-slate-600">
            {head}
          </thead>
          <tbody className="divide-y divide-slate-100">
            {children.length ? children : <tr><td className={`${td} text-slate-600`}>{empty}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** The expanded row: this product's QC lots, sales orders and its group's forecast,
 * each in the order the planner reads them (earliest need first). */
function DetailRow({ p, master, views }: { p: Product; master: ProductMasterState; views: PlanningViewsState }) {
  const [editingOrder, setEditingOrder] = useState<SalesOrder | null>(null);
  const lots = [...views.lots.filter((l) => l.material_no === p.material_no)]
    .sort((a, b) => a.release_date.localeCompare(b.release_date) || a.lot_no.localeCompare(b.lot_no));
  const orders = byNeed(views.orders.filter((o) => o.material_no === p.material_no));
  const open = orders.filter((o) => o.status === 'open').length;
  const forecasts = [...views.forecasts.filter((f) => f.group_code === p.group_code)]
    .sort((a, b) => a.forecast_month.localeCompare(b.forecast_month) || a.source.localeCompare(b.source));
  const groupDisp = master.groups.find((g) => g.id === p.group_code)?.disp ?? p.group_code;
  return (
    <tr className="bg-slate-50">
      <td colSpan={11} className="px-5 py-3">
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
          <div className="xl:col-span-2">
            <MiniTable caption={orders.length ? `Sales orders, ${open} of ${orders.length} open` : 'Sales orders'} empty="No sales orders for this product" head={
              <tr><th className={th}>Order / item</th><th className={th}>Ship to</th><th className={`${th} text-right`}>Ordered (t)</th><th className={`${th} text-right`}>Open (t)</th><th className={th}>Due</th><th className={th}>Status</th><th className={th}>Changed</th><th className={th}><span className="sr-only">Edit</span></th></tr>
            }>
              {orders.map((o) => (
                <tr key={`${o.order_no}/${o.item_no}`}>
                  <td className={`${td} tabular-nums`}>{o.order_no}/{o.item_no}</td>
                  <td className={`${td} tabular-nums`}>{o.ship_to ?? '—'}</td>
                  <td className={`${td} text-right tabular-nums`}>{orderTons.format(o.tons)}</td>
                  <td className={`${td} text-right tabular-nums font-semibold`}>{orderTons.format(o.open_tons)}</td>
                  <td className={`${td} whitespace-nowrap`}>{formatDay(o.due_date)}</td>
                  <td className={td}><Status value={o.status} /></td>
                  <td className={`${td} whitespace-nowrap`}>
                    {o.updated_at ? new Date(o.updated_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '—'}
                  </td>
                  <td className={td}>
                    <button type="button" className="btn btn-sm"
                      aria-label={`Edit sales order ${o.order_no}/${o.item_no}`}
                      disabled={editingOrder !== null} onClick={() => setEditingOrder(o)}>
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </MiniTable>
            {editingOrder && (
              <SalesOrderEditor order={editingOrder} save={views.saveSalesOrder} close={() => setEditingOrder(null)} />
            )}
          </div>
          <MiniTable caption="QC lots" empty="No QC lots for this product" head={
            <tr><th className={th}>Lot</th><th className={`${th} text-right`}>Tons</th><th className={th}>Produced</th><th className={th}>Release</th><th className={th}>Status</th></tr>
          }>
            {lots.map((l) => (
              <tr key={l.lot_no}>
                <td className={`${td} tabular-nums`}>{l.lot_no}</td>
                <td className={`${td} text-right tabular-nums`}>{formatNumber(l.tons)}</td>
                <td className={`${td} whitespace-nowrap`}>{formatDay(l.produced_date)}</td>
                <td className={`${td} whitespace-nowrap`}>{formatDay(l.release_date)}</td>
                <td className={td}><Status value={l.status} /></td>
              </tr>
            ))}
          </MiniTable>
          <MiniTable caption={`Monthly forecast of the whole ${groupDisp} group`} empty="No forecast rows for this group" head={
            <tr><th className={th}>Month</th><th className={th}>Source</th><th className={`${th} text-right`}>Tons</th><th className={th}>Updated by</th></tr>
          }>
            {forecasts.map((f) => (
              <tr key={`${f.forecast_month}/${f.source}`}>
                <td className={`${td} whitespace-nowrap`}>{formatMonth(f.forecast_month)}</td>
                <td className={td}>{f.source === 'manual' ? 'Manual, counts before the engine' : 'Forecast engine'}</td>
                <td className={`${td} text-right tabular-nums`}>{formatNumber(f.tons)}</td>
                <td className={td}>{f.updated_by ?? '—'}</td>
              </tr>
            ))}
          </MiniTable>
        </div>
        <p className="mt-2 text-xs text-slate-600">Last change: {p.updated_by}, {new Date(p.updated_at).toLocaleDateString('en-GB', { dateStyle: 'medium' })}</p>
      </td>
    </tr>
  );
}

/** A column header that sorts on click (asc → desc → back to the default
 * group order); the arrow shows the active direction. */
function SortableTh({ label, column, sort, onSort, right = false }: {
  label: string; column: ProductSortColumn; sort: ProductSort | null; onSort: (column: ProductSortColumn) => void; right?: boolean;
}) {
  const active = sort?.column === column;
  return (
    <th className={`px-3 py-2.5 align-bottom ${right ? 'text-right' : ''}`} aria-sort={active ? (sort!.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
      <button type="button"
        className={`inline-flex items-end gap-0.5 text-xs font-medium ${right ? 'text-right' : 'text-left'} ${active ? 'text-ube-700' : 'text-slate-600 hover:text-slate-900'}`}
        onClick={() => onSort(column)}>
        {label}
        {active && (sort!.dir === 'asc' ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />)}
      </button>
    </th>
  );
}

const noteStyle = (ok: boolean) => `border-b border-slate-200 px-5 py-2.5 text-[13px] ${ok ? 'bg-emerald-50 text-emerald-900' : 'bg-rose-50 text-rose-800'}`;

interface Published {
  rows: number;
  groups: string[];
  first_month: string | null;
  last_month: string | null;
  inserted: number;
  updated: number;
}

/** What an update of the monthly forecast brought. */
function published(source: string, report: Published, unknown: string[]): string {
  const { rows, groups, first_month: first, last_month: last, inserted, updated } = report;
  return `${source}: ${plural(rows, 'monthly forecast')} for ${groups.join(', ') || 'no group'}${first && last ? `, ${formatMonth(first)} to ${formatMonth(last)}` : ''}; `
    + `${formatRounded(inserted)} new, ${formatRounded(updated)} updated.${unknown.length ? ` Not a plant group: ${unknown.join(', ')}.` : ''}`;
}

// Product master: every SAP material with its group, minimum stock and the
// planning inputs (stock, QC lots, open orders) that the plan is built from.
export function ProductMaster({ master, views }: { master: ProductMasterState; views: PlanningViewsState }) {
  const [groupFilter, setGroupFilter] = useState('');
  const [showInactive, setShowInactive] = useState(true);
  const [query, setQuery] = useState('');
  const [belowMinOnly, setBelowMinOnly] = useState(false);
  const [sort, setSort] = useState<ProductSort | null>(null);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [rowError, setRowError] = useState<{ material: string; text: string } | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [engineNote, setEngineNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [salePublishing, setSalePublishing] = useState(false);
  const [saleNote, setSaleNote] = useState<{ ok: boolean; text: string } | null>(null);

  // Writes the forecast engine's monthly group forecast as engine rows
  const updateFromEngine = async () => {
    setPublishing(true);
    try {
      const r = await publishEngineForecast();
      setEngineNote({
        ok: true,
        text: published('From the forecast engine', r, r.skipped_grades),
      });
      await views.refresh();
    } catch (err) {
      setEngineNote({ ok: false, text: describeFailure(err) });
    } finally {
      setPublishing(false);
    }
  };

  // Imports the client's Sale forecast (Product Status workbook) as manual
  // group forecasts - manual rows override the engine's numbers in planning
  const updateFromSaleForecast = async () => {
    setSalePublishing(true);
    try {
      const r = await publishSaleForecast();
      setSaleNote({
        ok: true,
        text: published('From the Sale forecast', r, r.skipped_segments),
      });
      await views.refresh();
    } catch (err) {
      setSaleNote({ ok: false, text: describeFailure(err) });
    } finally {
      setSalePublishing(false);
    }
  };

  const groupName = (id: string) => master.groups.find((g) => g.id === id)?.disp ?? id;
  const shown = useMemo(
    () => applyFilterSort(master.products, views, {
      query, groupCode: groupFilter, showInactive, belowMinOnly, sort,
    }),
    [master.products, views, query, groupFilter, showInactive, belowMinOnly, sort],
  );
  const activeCount = master.products.filter((p) => p.is_active).length;
  const adjustmentCount = views.stock?.adjustments.length ?? 0;

  const startEdit = (p: Product) => {
    setEditing(p.material_no);
    // the adjust box pre-fills with the current adjustment ('' = none); it
    // works with or without an imported snapshot
    setDraft(draftOf(p, figuresOf(p, views).adjust));
    setRowError(null);
  };

  const saveEdit = async (p: Product) => {
    if (!draft) return;
    const minimum = parseTons(draft.min_stock_tons, 'Minimum stock');
    if (typeof minimum === 'string') return setRowError({ material: p.material_no, text: minimum });
    const adjust = figuresOf(p, views).adjust;
    let tons: number | null = null;
    if (draft.adjust_tons.trim() !== '') {
      const parsed = parseTons(draft.adjust_tons, 'Stock adjust');
      if (typeof parsed === 'string') return setRowError({ material: p.material_no, text: parsed });
      tons = parsed;
    }
    const change = {
      ...(draft.description !== p.description && { description: draft.description }),
      ...(draft.group_code !== p.group_code && { group_code: draft.group_code }),
      ...(minimum !== p.min_stock_tons && { min_stock_tons: minimum }),
    };
    if (Object.keys(change).length > 0) {
      const failure = await master.save(p.material_no, change);
      if (failure) return setRowError({ material: p.material_no, text: failure });
    }
    // the hand-entered stock wins over the import; empty clears it back
    if (tons !== adjust) {
      const failure = await views.setStockAdjustment(p.material_no, tons);
      if (failure) return setRowError({ material: p.material_no, text: failure });
    }
    setEditing(null);
  };

  const toggleActive = async (p: Product) => {
    const failure = await master.save(p.material_no, { is_active: !p.is_active });
    setRowError(failure ? { material: p.material_no, text: failure } : null);
  };

  const sortOn = (column: ProductSortColumn) => setSort((current) => nextSort(column, current));

  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 px-5 pt-4">
        <div className="min-w-[min(100%,20rem)] flex-1">
          <h2 className="panel-title">Products</h2>
          <p className="panel-note">
            {activeCount} active of {master.products.length}. Open a row for its orders, lots and forecast. A product that is no longer sold is
            deactivated, not deleted.
          </p>
          <p className="mt-1 text-xs leading-5 text-slate-600">
            {views.loading
              ? 'Loading the planning data'
              : `${views.stock?.snapshot_date ? `Stock of ${formatDay(views.stock.snapshot_date)}` : 'No stock imported yet'}. A value under Stock adjust replaces it in the plan${adjustmentCount ? ` (${adjustmentCount} active)` : ''}.`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn btn-sm" onClick={() => void updateFromEngine()} disabled={publishing}
            title="Take the monthly forecast of the trained models; amounts entered by hand still count before it">
            {publishing ? 'Updating…' : 'Update from forecast engine'}
          </button>
          <button type="button" className="btn btn-sm" onClick={() => void updateFromSaleForecast()} disabled={salePublishing}
            title="Take the Sale forecast of the Product Status workbook as the planner's own amounts, which count before the engine's">
            {salePublishing ? 'Importing…' : 'Update from Sale forecast'}
          </button>
          <button type="button" className="btn btn-sm" onClick={() => void master.refresh()} disabled={master.loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${master.loading ? 'animate-spin' : ''}`} aria-hidden="true" />Refresh
          </button>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => setAdding(true)} disabled={adding || master.groups.length === 0}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />Add product
          </button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-slate-200 px-5 pb-4 pt-3 text-[13px] text-slate-700">
        <span className="relative max-sm:w-full">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" aria-hidden="true" />
          <input type="search" aria-label="Search material or description" placeholder="Material or description"
            className="field w-full py-1.5 pl-8 text-[13px] sm:w-64" value={query} onChange={(e) => setQuery(e.target.value)} />
        </span>
        <select aria-label="Filter by group" className="field py-1.5 text-[13px]" value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)}>
          <option value="">All groups</option>
          {master.groups.map((g) => (
            <option key={g.id} value={g.id}>{g.disp}</option>
          ))}
        </select>
        <label className="flex items-center gap-1.5">
          <input type="checkbox" className="accent-ube-600" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
          Show inactive
        </label>
        <label className="flex items-center gap-1.5" title="Only products whose stock, with the adjustment, is below their minimum">
          <input type="checkbox" className="accent-ube-600" checked={belowMinOnly} onChange={(e) => setBelowMinOnly(e.target.checked)} />
          Below minimum only
        </label>
        <span className="text-xs text-slate-600 sm:ml-auto">{shown.length} of {master.products.length} shown</span>
      </div>

      {engineNote && (
        <p role={engineNote.ok ? 'status' : 'alert'} className={noteStyle(engineNote.ok)}>
          {engineNote.ok ? engineNote.text : `Could not update from the forecast engine: ${engineNote.text}`}
        </p>
      )}
      {saleNote && (
        <p role={saleNote.ok ? 'status' : 'alert'} className={noteStyle(saleNote.ok)}>
          {saleNote.ok ? saleNote.text : `Could not update from the Sale forecast: ${saleNote.text}`}
        </p>
      )}
      {views.error && (
        <p role="alert" className={noteStyle(false)}>
          Could not load the planning data: {views.error}
        </p>
      )}

      {adding && <AddProductForm master={master} onDone={() => setAdding(false)} />}

      <div className="table-scroll">
        <table className="w-full min-w-[960px] text-left text-[13px] text-slate-700">
          <thead className="border-b border-slate-200 bg-slate-50">
            <tr>
              <th className="w-12 px-3"><span className="sr-only">Details</span></th>
              <SortableTh label="Material" column="material" sort={sort} onSort={sortOn} />
              <SortableTh label="Description" column="description" sort={sort} onSort={sortOn} />
              <SortableTh label="Group" column="group" sort={sort} onSort={sortOn} />
              <SortableTh label="Min stock (t)" column="min_stock" sort={sort} onSort={sortOn} right />
              <SortableTh label="Stock (t)" column="stock" sort={sort} onSort={sortOn} right />
              <SortableTh label="Stock adjust (t)" column="adjust" sort={sort} onSort={sortOn} right />
              <SortableTh label="In QC (t)" column="in_qc" sort={sort} onSort={sortOn} right />
              <SortableTh label="Open orders (t)" column="open_orders" sort={sort} onSort={sortOn} right />
              <SortableTh label="Status" column="status" sort={sort} onSort={sortOn} />
              <th className="px-3"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {master.error ? (
              <tr><td colSpan={11} className="py-8 text-center text-rose-700">Could not load the product master: {master.error}</td></tr>
            ) : shown.length === 0 ? (
              <tr><td colSpan={11} className="py-8 text-center text-slate-600">{master.loading ? 'Loading the products' : 'No products to show'}</td></tr>
            ) : (
              shown.map((p) => {
                const isEditing = editing === p.material_no && draft !== null;
                const saving = master.busy === p.material_no;
                const fig = figuresOf(p, views);
                const short = fig.onHand !== null && fig.onHand < p.min_stock_tons;
                const isExpanded = expanded === p.material_no;
                return (
                  <Fragment key={p.material_no}>
                    <tr className={p.is_active ? 'hover:bg-slate-50' : 'bg-slate-50 text-slate-500'}>
                      <td className="py-2 pl-3 text-center">
                        <button type="button" aria-expanded={isExpanded} aria-label={`Details of ${p.material_no}`}
                          className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          onClick={() => setExpanded(isExpanded ? null : p.material_no)}>
                          {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                        </button>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 font-medium tabular-nums text-slate-900">{p.material_no}</td>
                      <td className="px-3 py-2">
                        {isEditing ? (
                          <input aria-label={`Description of ${p.material_no}`} className={`${input} w-full`} value={draft.description}
                            onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
                        ) : p.description}
                        {rowError?.material === p.material_no && <p role="alert" className="mt-1 text-xs text-rose-700">{rowError.text}</p>}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">
                        {isEditing ? (
                          <GroupSelect label={`Group of ${p.material_no}`} groups={master.groups} value={draft.group_code}
                            onChange={(v) => setDraft({ ...draft, group_code: v })} />
                        ) : <GroupName group={p.group_code}>{groupName(p.group_code)}</GroupName>}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {isEditing ? (
                          <input aria-label={`Minimum stock of ${p.material_no}`} className={`${input} w-24 text-right`} inputMode="decimal"
                            value={draft.min_stock_tons} onChange={(e) => setDraft({ ...draft, min_stock_tons: e.target.value })} />
                        ) : formatNumber(p.min_stock_tons)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {views.loading ? '…' : fig.base === null ? '—' : (
                          <span className={fig.adjust === null && short ? 'text-rose-600 font-bold' : ''}>
                            {formatNumber(fig.base)}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {isEditing ? (
                          <input aria-label={`Stock adjust of ${p.material_no}`} className={`${input} w-24 text-right`} inputMode="decimal"
                            placeholder="—"
                            title="Hand-entered stock: the plan uses this instead of the Stock column (clear it to fall back)"
                            value={draft.adjust_tons} onChange={(e) => setDraft({ ...draft, adjust_tons: e.target.value })} />
                        ) : views.loading ? '…' : fig.adjust === null ? (
                          <span className="text-slate-500">—</span>
                        ) : (
                          <span title="Hand-entered stock: the plan uses this instead of the Stock column (Edit the row and clear it to fall back)"
                            className={short ? 'text-rose-600 font-bold' : 'font-bold text-ube-700'}>
                            {formatNumber(fig.adjust)}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {views.loading ? '…' : fig.inQcTons === 0 ? '—' : formatNumber(fig.inQcTons)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right">
                        {views.loading ? '…' : fig.openTons === 0 ? '—' : (
                          <>
                            <span className="tabular-nums">{formatNumber(fig.openTons)}</span>
                            {fig.nextDue && <span className="block text-xs text-slate-600">next due {formatDay(fig.nextDue)}</span>}
                          </>
                        )}
                      </td>
                      <td className="px-3 py-2">{p.is_active ? 'Active' : <span className="chip bg-slate-200 text-slate-700">Inactive</span>}</td>
                      <td className="space-x-1.5 whitespace-nowrap py-2 pl-3 pr-5 text-right">
                        {isEditing ? (
                          <>
                            <button type="button" className="btn btn-sm btn-primary" disabled={saving}
                              onClick={() => void saveEdit(p)}>{saving ? 'Saving…' : 'Save'}</button>
                            <button type="button" className="btn btn-sm" onClick={() => setEditing(null)}>Cancel</button>
                          </>
                        ) : (
                          <>
                            <button type="button" className="btn btn-sm" onClick={() => startEdit(p)} disabled={saving}>Edit</button>
                            <button type="button" onClick={() => void toggleActive(p)} disabled={saving}
                              className={`btn btn-sm border-transparent bg-transparent text-slate-600 ${p.is_active ? 'hover:border-rose-200 hover:bg-white hover:text-rose-700' : 'hover:border-slate-300 hover:bg-white hover:text-slate-900'}`}>
                              {p.is_active ? 'Deactivate' : 'Reactivate'}
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                    {isExpanded && <DetailRow p={p} master={master} views={views} />}
                  </Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
