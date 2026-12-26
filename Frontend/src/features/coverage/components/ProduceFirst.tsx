import { GroupName } from '@/components/ui/GroupName';
import { dispOf } from '@/features/optimize/grades';
import type { ProductGroup } from '@/features/planning-data/types';
import { formatDay, formatRounded } from '@/lib/format';

import type { OrderCoverage } from '../api';

const ROWS = 8;

/** The products whose orders run out of stock first. */
export function ProduceFirst({ coverage, groups }: { coverage: OrderCoverage; groups: ProductGroup[] }) {
  const urgent = coverage.products.filter((p) => p.first_due);
  return (
    <section className="card overflow-hidden" aria-labelledby="produce-first">
      <div className="px-5 pb-3 pt-4">
        <h2 id="produce-first" className="panel-title">Needed first</h2>
        <p className="panel-note">
          Products whose stock and lots in QC run out before their orders do, by due date. Output leaves QC {coverage.qc_days} days
          after production.
        </p>
      </div>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Product</th>
              <th>Group</th>
              <th>Order due</th>
              <th>Produce by</th>
              <th className="num">To produce (t)</th>
            </tr>
          </thead>
          <tbody>
            {urgent.slice(0, ROWS).map((p) => (
              <tr key={p.material_no}>
                <td>
                  <span className="font-medium text-slate-900">{p.description}</span>
                  <span className="block text-xs text-slate-500">{p.material_no}</span>
                </td>
                <td><GroupName group={p.group}>{dispOf(p.group, groups)}</GroupName></td>
                <td className="whitespace-nowrap">{formatDay(p.first_due!)}</td>
                <td className="whitespace-nowrap">
                  {formatDay(p.produce_by!)}
                  {p.produce_by! < coverage.start_date && <span className="block text-xs font-medium text-rose-700">Too late</span>}
                </td>
                <td className="num font-medium text-slate-900">{formatRounded(p.to_produce_tons)}</td>
              </tr>
            ))}
            {urgent.length === 0 && (
              <tr><td colSpan={5} className="text-slate-500">Stock and lots in QC cover every open order.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {urgent.length > ROWS && (
        <p className="border-t border-slate-200 px-5 py-2.5 text-xs text-slate-600">
          {ROWS} of {urgent.length} products that need new production. The production plan schedules all of them.
        </p>
      )}
    </section>
  );
}
