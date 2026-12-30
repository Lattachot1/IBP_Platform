'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { describeFailure, postRaw, putJson } from '@/lib/apiClient';
import { PLANNING_WORKFLOW_PATH } from './api';
import { PlanningSettings } from './components/PlanningSettings';
import type { RegisteredProduct, ShipToRule } from './types';
import { usePlanningWorkflow, type ProductMasterState } from './usePlanningData';

const control = 'rounded-md border border-slate-300 bg-white px-3 py-2 text-sm';
const action = 'rounded-md bg-blue-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50';
const cell = 'border-b border-slate-100 p-3';
const num = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });
const emptyRule: ShipToRule = { material: '', ship_to: '', code: '', customer: '' };
const codesOf = (product: RegisteredProduct) => product.code_specs ?? product.codes;
const shipToKey = (rule: ShipToRule) => [rule.material, rule.ship_to].filter(Boolean).join('-');
const views = [
  { id: 'records', label: 'Planning Records' },
  { id: 'ship-to-spec', label: 'Ship-to & Spec' },
  { id: 'planning-settings', label: 'Planning Settings' },
] as const;
type View = (typeof views)[number]['id'];

export function PlanningWorkspace({ master }: { master: ProductMasterState }) {
  const [view, setView] = useState<View>('records');
  const { data, error: loadError, reload } = usePlanningWorkflow();
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [newProduct, setNewProduct] = useState<{ name: string; group: string; codes: string[] } | null>(null);
  const [addError, setAddError] = useState('');
  const [edit, setEdit] = useState('');
  const [codes, setCodes] = useState<string[]>([]);
  const [rule, setRule] = useState<ShipToRule>(emptyRule);
  const [ruleSearch, setRuleSearch] = useState('');
  const [importSummary, setImportSummary] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    function readView() {
      const hash = window.location.hash.slice(1);
      setView(views.find(item => item.id === hash)?.id ?? 'records');
    }
    readView();
    window.addEventListener('hashchange', readView);
    return () => window.removeEventListener('hashchange', readView);
  }, []);

  function selectView(selected: View) {
    if (selected === view) return;
    const url = new URL(window.location.href);
    url.hash = selected === 'records' ? '' : selected;
    window.history.replaceState(window.history.state, '', url);
    setView(selected);
    setError('');
    void reload();
  }

  async function save(path: string, payload: unknown, done: () => void) {
    setBusy(true);
    setError('');
    try {
      await putJson(PLANNING_WORKFLOW_PATH + path, payload);
      await reload();
      done();
    } catch (e) { setError(describeFailure(e)); }
    finally { setBusy(false); }
  }
  const productsByKey = new Map(master.products.map(product => [product.material_no, product]));
  const products = (data?.products ?? []).map(family => {
    const settings = productsByKey.get(family.material_no);
    return settings ? {
      ...family, description: settings.description, group_code: settings.group_code, is_active: settings.is_active,
    } : family;
  });
  const groups = Array.from(new Set([...master.groups.map(group => group.id), ...products.map(p => p.group_code)]));
  const query = search.trim().toLowerCase();
  const filtered = products.filter(p =>
    (!groupFilter || p.group_code === groupFilter) &&
    (!statusFilter || p.is_active === (statusFilter === 'active')) &&
    [p.description, p.group_code, ...codesOf(p), ...p.codes].some(value => value.toLowerCase().includes(query)),
  );
  const codeColumns = Array.from({ length: Math.max(4, codes.length, ...filtered.map(p => codesOf(p).length)) }, (_, i) => i);
  const options = Array.from(new Set(products.flatMap(p => [...p.codes, ...codesOf(p), p.material_no])))
    .filter(code => code.split('-')[0] === rule.material);
  const missing = data?.pending ?? [];
  const filteredRules = (data?.mappings ?? []).filter(r =>
    [r.ship_to, r.customer, r.material, r.code, shipToKey(r)].join(' ').toLowerCase().includes(ruleSearch.trim().toLowerCase()));

  async function addProduct() {
    if (!newProduct || master.busy) return;
    const specs = newProduct.codes.map(code => code.trim().toUpperCase()).filter(Boolean);
    const description = newProduct.name.trim();
    if (!description || !newProduct.group || !specs.length) {
      setAddError('Enter a product name, product group and at least one CodeSpec.');
      return;
    }
    setAddError('');
    const failure = await master.add({
      description, group_code: newProduct.group, codes: specs, material_no: specs[0], min_stock_tons: 0,
    });
    if (failure) {
      setAddError(failure);
      return;
    }
    setNewProduct(null);
    setSearch(specs[0]);
    setGroupFilter(newProduct.group);
    setStatusFilter('active');
    await reload();
  }

  async function importMappings(file: File) {
    setBusy(true);
    setError('');
    try {
      const result = await postRaw<{ inserted: number; ambiguous_pairs: number }>(
        PLANNING_WORKFLOW_PATH + '/ship-to/from-workbook', file, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      await reload();
      setImportSummary(`${result.inserted} rules added · ${result.ambiguous_pairs} pairs require confirmation`);
    } catch (e) { setError(describeFailure(e)); }
    finally { setBusy(false); }
  }
  return <div className="space-y-4">
    {!!missing.length && <button onClick={() => selectView('ship-to-spec')} className="w-full rounded-lg border border-amber-300 bg-amber-50 p-3 text-left text-sm font-medium">
      Review {missing.length} unmapped order lines · {num.format(missing.reduce((s, o) => s + o.open_tons, 0))} t
    </button>}
    <nav aria-label="Planning views" className="flex flex-wrap gap-2">
      {views.map(({ id, label }) =>
        <button type="button" key={id} aria-pressed={id === view} className={view === id ? action : control}
          onClick={() => selectView(id)}>{label}</button>)}
      {data && !missing.length && <Link className={control} href="/optimize#monthly-demand">Edit monthly demand →</Link>}
    </nav>
    {(error || loadError) && <div role="alert" className="rounded border border-rose-200 p-3 text-rose-700">{error || loadError}
      <button className="ml-3 underline" onClick={() => { setError(''); void reload(); }}>Refresh</button></div>}
    {!data && !loadError && <p>Loading planning data…</p>}
    {data && view === 'records' && <section className="rounded-xl border bg-white p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">Product Master</h2>
        <button type="button" className={action} disabled={!!newProduct || !!edit || busy || !master.groups.length}
          onClick={() => {
            const group = master.groups.find(item => item.id === groupFilter) ?? master.groups[0];
            setAddError('');
            setNewProduct({ name: '', group: group.id, codes: ['', '', '', ''] });
          }}>Add product</button>
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input className={control} type="search" aria-label="Search products" placeholder="Search product or code" value={search} onChange={e => setSearch(e.target.value)} />
        <select className={control} aria-label="Filter by Product Group" value={groupFilter} onChange={e => setGroupFilter(e.target.value)}>
          <option value="">All Product Groups</option>
          {groups.map(group => <option key={group}>{group}</option>)}
        </select>
        <select className={control} aria-label="Filter by status" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
        {(search || groupFilter || statusFilter) && <button type="button" className={control}
          onClick={() => { setSearch(''); setGroupFilter(''); setStatusFilter(''); }}>Clear filters</button>}
        <p className="text-sm text-slate-600" aria-live="polite">{filtered.length} of {products.length} products</p>
      </div>
      {newProduct && <form aria-label="New product" className="mb-4 space-y-3 rounded-lg border border-blue-200 bg-blue-50/50 p-4"
        onSubmit={e => { e.preventDefault(); void addProduct(); }}>
        <fieldset disabled={!!master.busy} className="space-y-3">
          <div className="flex flex-wrap gap-3">
            <label className="flex flex-col gap-1 text-sm">Product
              <input className={control} required maxLength={100} value={newProduct.name}
                onChange={e => setNewProduct({ ...newProduct, name: e.target.value })} />
            </label>
            <label className="flex flex-col gap-1 text-sm">Product Group
              <select className={control} required value={newProduct.group} onChange={e => setNewProduct({ ...newProduct, group: e.target.value })}>
                {master.groups.map(group => <option key={group.id} value={group.id}>{group.id}</option>)}
              </select>
            </label>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            {newProduct.codes.map((code, i) => <label key={i} className="flex flex-col gap-1 text-sm">
              {i === 0 ? 'CodeSpec1 (required)' : `CodeSpec${i + 1}`}
              <input className={`${control} w-36`} required={i === 0} maxLength={40} value={code}
                onChange={e => setNewProduct({ ...newProduct, codes: newProduct.codes.map((value, j) => j === i ? e.target.value : value) })} />
            </label>)}
            <button type="button" className={control} onClick={() => setNewProduct({ ...newProduct, codes: [...newProduct.codes, ''] })}>Add code</button>
          </div>
          {addError && <p role="alert" className="text-sm text-rose-700">{addError}</p>}
          <div className="flex gap-2">
            <button type="submit" className={action}>{master.busy === 'new' ? 'Saving…' : 'Save product'}</button>
            <button type="button" className={control} onClick={() => setNewProduct(null)}>Cancel</button>
          </div>
        </fieldset>
      </form>}
      {master.error && <p role="alert" className="mb-3 text-sm text-rose-700">{master.error}
        <button type="button" className="ml-2 underline" onClick={() => void master.refresh()}>Retry loading groups</button></p>}
      <div className="max-h-[65vh] overflow-auto"><table className="w-full text-left text-sm">
        <thead className="sticky top-0 bg-slate-100"><tr>
          {['Product Group', 'Product', ...codeColumns.map(i => `CodeSpec${i + 1}`)].map(h => <th scope="col" key={h} className={cell}>{h}</th>)}
          <th scope="col" className={cell}><span className="sr-only">Actions</span></th>
        </tr></thead>
        <tbody>{filtered.map(p => <tr key={p.material_no}>
          <td className={cell}>{p.group_code}</td>
          <th scope="row" className={cell}>{p.description}{!p.is_active && <small className="block font-normal text-slate-500">Inactive</small>}</th>
          {codeColumns.map(i => <td key={i} className={`${cell} whitespace-nowrap font-mono`}>
            {edit === p.material_no
              ? <input aria-label={`CodeSpec${i + 1}`} value={codes[i] ?? ''} className={`${control} w-36`}
                onChange={e => setCodes(codeColumns.map(j => j === i ? e.target.value : codes[j] ?? ''))} />
              : codesOf(p)[i] || '—'}
          </td>)}
          <td className={cell}>{edit === p.material_no ? <div className="flex gap-1">
            {codes.filter(c => c.trim()).length === codeColumns.length && <button className={control}
              onClick={() => setCodes([...codes, ''])}>Add code</button>}
            <button className={action} disabled={busy || !codes.some(code => code.trim())}
              onClick={() => void save('/products/' + encodeURIComponent(edit) + '/codes',
                { codes: codes.map(c => c.trim()).filter(Boolean) }, () => { setEdit(''); setCodes([]); })}>Save</button>
            <button className={control} disabled={busy} onClick={() => { setEdit(''); setCodes([]); }}>Cancel</button></div>
            : <button className={`${control} whitespace-nowrap`} disabled={busy || !!newProduct}
              onClick={() => { setEdit(p.material_no); setCodes([...codesOf(p)]); }}>Edit codes</button>}</td>
        </tr>)}</tbody></table>{!filtered.length && <p className="p-3">No matching products.</p>}</div>
    </section>}
    {data && view === 'ship-to-spec' && <section className="space-y-4 rounded-xl border bg-white p-5">
      <h2 className="text-lg font-bold">Ship-to &amp; Spec</h2>
      <p className="text-sm text-slate-600">{data.source_updated_at ? 'SAP/ZSDR snapshot · ' + data.source_updated_at : 'Using existing sales orders until the first SAP/ZSDR snapshot arrives.'}</p>
      {!!missing.length && <div className="max-h-52 overflow-auto"><table className="w-full text-left text-sm"><caption className="text-left font-semibold">Orders awaiting mapping</caption>
        <thead><tr>{['Order', 'Ship-to', 'Material', 'Loading date', 'Tons', ''].map(h => <th className={cell} key={h}>{h}</th>)}</tr></thead><tbody>{missing.map(o => <tr key={o.order_no + '/' + o.item_no}>
          {[o.order_no, o.ship_to ?? '—', o.material_no, o.due_date, num.format(o.open_tons)].map((v, i) => <td key={i} className={cell}>{v}</td>)}
          <td><button className={control} onClick={() => setRule({ ...emptyRule, ship_to: o.ship_to ?? '', material: o.material_no.split('-')[0] })}>Map order</button></td>
        </tr>)}</tbody></table></div>}
      <form className="flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); void save('/ship-to', rule, () => setRule(emptyRule)); }}>
        {(['material', 'ship_to', 'customer'] as const).map((field, i) => <label key={field} className="flex flex-col text-sm">
          {['Material', 'Ship-to Code', 'Ship-to Name'][i]}
          <input className={control} required={field !== 'customer'} value={rule[field]}
            onChange={e => setRule({ ...rule, [field]: field === 'material' ? e.target.value.toUpperCase() : e.target.value, ...(field === 'material' ? { code: '' } : {}) })} /></label>)}
        <label className="flex flex-col text-sm">Spec.<select className={control} required value={rule.code} onChange={e => setRule({ ...rule, code: e.target.value })}>
          <option value="">Select spec</option>{options.map(c => <option key={c} value={c}>{c.slice(rule.material.length + 1)}</option>)}</select></label>
        <button className={action} disabled={busy}>Save mapping</button>
      </form>
      <div className="flex flex-wrap gap-2">
        <input type="search" className={control} placeholder="Search customer or material" aria-label="Search mappings" value={ruleSearch} onChange={e => setRuleSearch(e.target.value)} />
        <label className={`${control} cursor-pointer focus-within:ring-2`}>Import Customer Spec
          <input type="file" aria-label="Import Customer Spec from Excel" accept=".xlsx" className="sr-only" disabled={busy}
            onChange={e => { const file = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (file) void importMappings(file); }} />
        </label>
      </div>
      {importSummary && <p role="status" className="text-sm">{importSummary}</p>}
      <div className="max-h-[48vh] overflow-auto"><table className="w-full text-left text-sm"><thead className="sticky top-0 bg-slate-100"><tr>{['Material', 'Material + Ship-to Code', 'Spec.', 'Ship-to Code', 'Ship-to Name', ''].map(h => <th className={cell} key={h}>{h}</th>)}</tr></thead>
        <tbody>{filteredRules.map(r => <tr key={shipToKey(r)}>
          {[r.material, shipToKey(r), r.code.slice(r.material.length + 1), r.ship_to, r.customer].map((v,i) => <td className={cell} key={i}>{v}</td>)}
          <td><button className={control} onClick={() => setRule(r)}>Edit</button></td></tr>)}</tbody></table></div>
      {!data.mappings.length && <p className="text-sm text-slate-500">No saved ship-to mappings.</p>}
    </section>}
    {data && view === 'planning-settings' && <PlanningSettings data={data} master={master} reload={reload} />}
  </div>;
}
