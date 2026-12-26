import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';

import { formatDay, formatNumber } from '@/lib/format';

import type { ImportKind, ImportReport } from '../types';
import type { CsvImportState } from '../usePlanningData';

interface KindInfo {
  kind: ImportKind;
  label: string;
  source: string;
  columns: string;
  rule: string;
}

export const IMPORT_KINDS: KindInfo[] = [
  {
    kind: 'stock',
    label: 'Stock',
    source: 'SAP stock list',
    columns: 'Material Number, Unrestricted. Optional: Stock Date, SU, Storage Location',
    rule: 'The file replaces the whole stock of its date; storage locations are added up',
  },
  {
    kind: 'qc-lots',
    label: 'Lots in QC',
    source: 'SAP inspection lots',
    columns: 'Inspection Lot, Material Number, Lot Qty, Production Date, Release Date. Optional: Usage Decision (blank / A / R), SU',
    rule: 'New lots are added, known lot numbers are updated',
  },
  {
    kind: 'sales-orders',
    label: 'Sales orders',
    source: 'SAP sales order items',
    columns: 'Sales Order Number, Sales Order Item, Material Number, Order Qty, Req. Delivery Date. Optional: Delivered Qty, Status, SU',
    rule: 'New order items are added, known ones are updated; items that are not in the file stay as they are',
  },
  {
    kind: 'forecasts',
    label: 'Forecast',
    source: 'Monthly forecast per product group',
    columns: 'GroupCode, ForecastMonth (yyyy-mm), Tons. Optional: Source (engine or manual; manual if empty)',
    rule: 'New months are added, known ones are updated; a manual amount counts before one from the engine',
  },
];

function Counts({ report }: { report: ImportReport }) {
  const parts = [`${formatNumber(report.rows_read)} rows read`, `${formatNumber(report.records)} records`];
  if (report.inserted !== undefined) parts.push(`${formatNumber(report.inserted)} new`);
  if (report.updated) parts.push(`${formatNumber(report.updated)} updated`);
  if (report.replaced) parts.push(`${formatNumber(report.replaced)} replaced`);
  if (report.snapshot_date) parts.push(`stock of ${formatDay(report.snapshot_date)}`);
  return <span>{parts.join(', ')}</span>;
}

function ProblemTable({ title, items, total, tone }: {
  title: string; items: ImportReport['errors']; total: number; tone: 'error' | 'warning';
}) {
  if (total === 0) return null;
  return (
    <div className="mt-3">
      <p className={`text-xs font-medium ${tone === 'error' ? 'text-rose-800' : 'text-amber-800'}`}>
        {title}{total > items.length ? ` (first ${items.length} of ${total})` : ` (${total})`}
      </p>
      <div className="mt-1.5 max-h-64 overflow-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-left text-xs text-slate-700">
          <thead className="bg-slate-50 text-slate-600 sticky top-0">
            <tr>
              <th className="py-2 px-3 w-16">Line</th>
              <th className="py-2 px-3 w-44">Column</th>
              <th className="py-2 px-3">Problem</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((p, i) => (
              <tr key={i}>
                <td className="py-1.5 px-3 tabular-nums">{p.row ?? '—'}</td>
                <td className="py-1.5 px-3">{p.column ?? 'whole file'}</td>
                <td className="py-1.5 px-3">{p.message}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// Upload a CSV: check it (dry run, nothing kept), then import the same file
export function CsvImportPanel({ imp }: { imp: CsvImportState }) {
  const info = IMPORT_KINDS.find((k) => k.kind === imp.kind) ?? IMPORT_KINDS[0];
  const { phase, report } = imp;

  return (
    <section className="card space-y-4 px-5 py-4">
      <div>
        <h2 className="panel-title">Import a CSV file</h2>
        <p className="panel-note">
          Check the file first, then import it. A file with any wrong line is rejected as a whole and nothing is saved.
        </p>
      </div>

      <div role="radiogroup" aria-label="File type" className="grid grid-cols-2 md:grid-cols-4 gap-2">
        {IMPORT_KINDS.map((k) => (
          <button key={k.kind} type="button" role="radio" aria-checked={k.kind === imp.kind} onClick={() => imp.setKind(k.kind)}
            className={`rounded-lg border p-3 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ube-600 ${
              k.kind === imp.kind ? 'border-ube-600 bg-ube-50 ring-1 ring-ube-600' : 'border-slate-200 hover:bg-slate-50'
            }`}>
            <div className="text-sm font-medium text-slate-900">{k.label}</div>
            <div className="text-xs text-slate-600">{k.source}</div>
          </button>
        ))}
      </div>

      <dl className="grid gap-x-4 gap-y-1 text-[13px] leading-5 text-slate-700 sm:grid-cols-[auto_minmax(0,1fr)]">
        <dt className="font-medium text-slate-900">Columns</dt><dd>{info.columns}</dd>
        <dt className="font-medium text-slate-900">What it does</dt><dd>{info.rule}</dd>
        <dt className="font-medium text-slate-900">Format</dt>
        <dd>Tons (SU = TO; KG is converted); dates as yyyy/mm/dd, yyyy-mm-dd or dd.mm.yyyy; only materials of the table above</dd>
      </dl>

      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-0">
          <span className="field-label">CSV file</span>
          <input aria-label="CSV file" type="file" accept=".csv,text/csv"
            className="max-w-full text-[13px] text-slate-700 file:mr-3 file:cursor-pointer file:rounded-lg file:border file:border-solid file:border-slate-300 file:bg-white file:px-3 file:py-2 file:text-[13px] file:font-medium file:text-slate-800 hover:file:bg-slate-50"
            onChange={(e) => imp.setFile(e.target.files?.[0] ?? null)} />
        </label>
        {imp.kind === 'stock' && (
          <label>
            <span className="field-label">Stock date, if the file has no Stock Date column</span>
            <input aria-label="Stock date" type="date" value={imp.stockDate} onChange={(e) => imp.setStockDate(e.target.value)}
              className="field" />
          </label>
        )}
        <button type="button" className="btn" disabled={!imp.canCheck} onClick={() => void imp.check()}>
          {phase === 'checking' ? 'Checking…' : 'Check file'}
        </button>
        <button type="button" className="btn btn-primary" disabled={!imp.canImport} onClick={() => void imp.commit()}>
          {phase === 'importing' ? 'Importing…' : 'Import'}
        </button>
      </div>

      {phase === 'checked' && report && (
        <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <div className="flex items-center gap-1.5 font-medium"><CheckCircle2 className="h-4 w-4" aria-hidden="true" />The file is valid. Nothing is saved yet.</div>
          <div className="mt-1"><Counts report={report} />. Press Import to save them.</div>
          <ProblemTable title="Warnings" items={report.warnings} total={report.warning_count} tone="warning" />
        </div>
      )}
      {phase === 'imported' && report && (
        <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <div className="flex items-center gap-1.5 font-medium"><CheckCircle2 className="h-4 w-4" aria-hidden="true" />Imported</div>
          <div className="mt-1"><Counts report={report} /></div>
          <ProblemTable title="Warnings" items={report.warnings} total={report.warning_count} tone="warning" />
        </div>
      )}
      {phase === 'rejected' && report && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
          <div className="flex items-center gap-1.5 font-medium"><XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />{imp.message}</div>
          <ProblemTable title="Errors" items={report.errors} total={report.error_count} tone="error" />
          <ProblemTable title="Warnings" items={report.warnings} total={report.warning_count} tone="warning" />
        </div>
      )}
      {phase === 'failed' && (
        <div role="alert" className="flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />Could not reach the import: {imp.message}
        </div>
      )}
    </section>
  );
}
