import { formatDay, formatRounded } from '@/lib/format';

import type { ClientFilesImport, ClientFilesSummary } from '../types';
import type { ClientFilesState } from '../usePlanningData';

const count = (n: number, one: string, many = `${one}s`) => `${formatRounded(n)} ${n === 1 ? one : many}`;

/** The changes of a check or an import, in words. */
function changesOf({ changes }: ClientFilesImport): string[] {
  return [
    changes.products_added > 0 && `${count(changes.products_added, 'new product')} added`,
    changes.lots_released > 0 && `${count(changes.lots_released, 'lot')} released from QC`,
    changes.items_cancelled > 0 && `${count(changes.items_cancelled, 'order item')} cancelled, because the order no longer lists them`,
    changes.open_orders_not_in_file > 0 && `${count(changes.open_orders_not_in_file, 'open order')} not in the files, kept as they are`,
  ].filter((text): text is string => typeof text === 'string');
}

function Report({ report }: { report: ClientFilesImport }) {
  const changes = changesOf(report);
  return (
    <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
      <p className="font-medium">{report.dry_run ? 'The files are readable. Nothing is changed yet.' : 'The planning data now matches the files.'}</p>
      {changes.length > 0 && <ul className="mt-1 list-disc pl-5">{changes.map((text) => <li key={text}>{text}</li>)}</ul>}
      {report.dry_run && (
        <p className="mt-1">
          Importing replaces the stock of {formatDay(report.snapshot_date)}, and overwrites orders and monthly forecasts that were edited here with the values in the files.
        </p>
      )}
    </div>
  );
}

function Contents({ data }: { data: ClientFilesSummary }) {
  const leftOut = data.left_out.reduce((sum, item) => sum + item.rows, 0);
  return (
    <>
      <div className="grid gap-x-10 gap-y-4 text-sm md:grid-cols-[auto_1fr]">
        <ul className="space-y-1">
          {data.files.map((file) => (
            <li key={file.name} className="flex justify-between gap-6">
              <span className="font-medium text-slate-900">{file.name}</span>
              <span className="tabular-nums text-slate-600">{formatDay(file.modified)}</span>
            </li>
          ))}
        </ul>
        <p className="max-w-2xl text-slate-700">
          Stock of {formatDay(data.snapshot_date)}: {formatRounded(data.stock_tons)} t for {count(data.products, 'product')}, and{' '}
          {count(data.qc_lots, 'lot')} in QC with {formatRounded(data.qc_tons)} t. {count(data.orders, 'order item')}, of which{' '}
          {formatRounded(data.open_orders)} are open with {formatRounded(data.open_tons)} t.{' '}
          {data.forecast_rows > 0 ? `${count(data.forecast_rows, 'monthly forecast')} per product group.` : 'No sale forecast.'}
        </p>
      </div>
      {leftOut > 0 && (
        <details className="text-sm">
          <summary className="w-fit cursor-pointer font-medium text-ube-600 hover:text-ube-700">
            {count(leftOut, 'row')} left out of the planning data: see why
          </summary>
          <div className="table-scroll mt-3 rounded-lg border border-slate-200">
            <table className="data-table" aria-label="Rows left out of the planning data">
              <thead>
                <tr><th>Sheet</th><th>Why</th><th className="num">Rows</th><th className="num">Tons</th><th>For example</th></tr>
              </thead>
              <tbody>
                {data.left_out.map((item) => (
                  <tr key={`${item.area}/${item.reason}`}>
                    <td className="whitespace-nowrap font-medium text-slate-900">{item.area}</td>
                    <td>{item.reason}</td>
                    <td className="num">{formatRounded(item.rows)}</td>
                    <td className="num">{item.tons ? formatRounded(item.tons) : '–'}</td>
                    <td className="text-slate-600">{item.examples.slice(0, 5).join(', ')}{item.examples.length > 5 && ', …'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </>
  );
}

/** The workbooks the client sent: what they hold, what is left out, and importing them again. */
export function ClientFilesCard({ state }: { state: ClientFilesState }) {
  const { files, report, busy, error } = state;
  return (
    <section className="card space-y-4 px-5 py-4" aria-labelledby="client-files">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="client-files" className="panel-title">Client files</h2>
          <p className="panel-note">The workbooks in the DemandModel/ folder of the backend. They stay on that computer and never go to git.</p>
        </div>
        {files?.available && (
          <div className="flex gap-2">
            <button type="button" className="btn" disabled={busy !== null} onClick={() => void state.check()}>
              {busy === 'checking' ? 'Checking…' : 'Check files'}
            </button>
            <button type="button" className="btn btn-primary" disabled={!state.canImport} onClick={() => void state.commit()}
              title={state.canImport ? undefined : 'Check the files first'}>
              {busy === 'importing' ? 'Importing…' : 'Import'}
            </button>
          </div>
        )}
      </div>
      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      {!files && !error && <p className="text-sm text-slate-600">Reading the client files…</p>}
      {files && !files.available && (
        <p className="text-sm text-slate-700">
          No client files yet. Put {files.needed.join(' and ')} in DemandModel/, then open this page again. A Product Status workbook there adds the sale forecast.
        </p>
      )}
      {report && <Report report={report} />}
      {files?.available && <Contents data={files} />}
    </section>
  );
}
