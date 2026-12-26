import { GroupName } from '@/components/ui/GroupName';
import { formatMonth, formatRounded } from '@/lib/format';

import { gradeColor } from '../grades';
import type { GradeMeta, OptimizeResult } from '../types';

const tonsOf = (day: OptimizeResult['days'][number], material: string) => day.products?.find((p) => p.material_no === material)?.tons ?? 0;

/** Tons of each product on each day. */
export function DailyOutput({ result, names, conflictDays }: { result: OptimizeResult; names: Record<string, string>; conflictDays: Set<number> }) {
  const groupOf = Object.fromEntries((result.planning?.products ?? []).map((p) => [p.material_no, p.group]));
  const materials: string[] = [];                    // in the order they are made
  for (const day of result.days) for (const p of day.products ?? []) if (!materials.includes(p.material_no)) materials.push(p.material_no);
  const total = (day: OptimizeResult['days'][number]) => (day.products ?? []).reduce((sum, p) => sum + p.tons, 0);
  return (
    <section className="card" aria-label="Output per product and day">
      <div className="px-5 py-4">
        <h2 className="panel-title">Output per product and day, in tons</h2>
      </div>
      <div className="max-h-[560px] overflow-auto">
        <table className="day-matrix">
          <thead>
            <tr>
              <th scope="col">Product</th>
              <th scope="col">Total</th>
              {result.days.map((day, i) => (
                <th key={day.iso} scope="col" className={day.wknd ? 'is-closed' : conflictDays.has(i) ? 'is-conflict' : ''} title={day.note || undefined}>
                  {(i === 0 || day.iso.endsWith('-01')) && <span className="block w-0 whitespace-nowrap font-semibold text-slate-900">{formatMonth(day.iso)}</span>}
                  {Number(day.iso.slice(8))}
                  <span className="block font-normal text-slate-500">{day.wd.slice(0, 2)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {materials.map((material) => (
              <tr key={material}>
                <th scope="row"><GroupName group={groupOf[material]}>{names[material] ?? material}</GroupName></th>
                <td>{formatRounded(result.days.reduce((sum, day) => sum + tonsOf(day, material), 0))}</td>
                {result.days.map((day) => {
                  const tons = tonsOf(day, material);
                  return <td key={day.iso} className={day.wknd ? 'is-closed' : ''}>{tons ? formatRounded(tons) : ''}</td>;
                })}
              </tr>
            ))}
            <tr className="is-total">
              <th scope="row">All products</th>
              <td>{formatRounded(result.days.reduce((sum, day) => sum + total(day), 0))}</td>
              {result.days.map((day) => <td key={day.iso} className={day.wknd ? 'is-closed' : ''}>{formatRounded(total(day))}</td>)}
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** What the plan makes against what each group needs. */
export function GroupRequirements({ result, grades }: { result: OptimizeResult; grades: GradeMeta[] }) {
  return (
    <section className="card px-5 py-4" aria-label="Output against requirement">
      <h2 className="panel-title">Output against what each group needs</h2>
      <p className="panel-note">Needed: orders due in the plan, minimum stock and the forecast, less stock and lots in QC.</p>
      <ul className="mt-4 space-y-3">
        {result.fulfillment.map((row) => {
          const share = row.demand > 0 ? Math.min(1, row.produced / row.demand) : row.produced > 0 ? 1 : 0;
          return (
            <li key={row.grade} className="grid grid-cols-[112px_minmax(0,1fr)] items-center gap-x-4 text-sm sm:grid-cols-[112px_minmax(0,1fr)_230px]">
              <GroupName group={row.grade} grades={grades} />
              <span className="h-3 overflow-hidden rounded bg-slate-100">
                <span className="block h-full rounded" style={{ width: `${share * 100}%`, background: gradeColor(row.grade) }} />
              </span>
              <span className="col-start-2 tabular-nums text-slate-700 sm:col-start-auto">
                {formatRounded(row.produced)} of {formatRounded(row.demand)} t
                {row.shortage > 0.5 && <span className="font-medium text-rose-700">, {formatRounded(row.shortage)} t short</span>}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
