import { GroupName } from '@/components/ui/GroupName';
import { dispOf } from '@/features/optimize/grades';
import type { ProductGroup } from '@/features/planning-data/types';
import { formatDay, formatRounded } from '@/lib/format';

import type { OrderCoverage } from '../api';

/** Stock against open orders for every product group. */
export function GroupCoverage({ coverage, groups }: { coverage: OrderCoverage; groups: ProductGroup[] }) {
  const rows = groups.flatMap((g) => coverage.groups.filter((row) => row.group === g.id));
  return (
    <section className="card overflow-hidden" aria-labelledby="group-coverage">
      <div className="px-5 pb-3 pt-4">
        <h2 id="group-coverage" className="panel-title">Orders and stock by product group</h2>
        <p className="panel-note">Stock only counts toward orders of the same product, so a group can hold stock and still need production.</p>
      </div>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Group</th>
              <th className="num">Open orders (t)</th>
              <th className="num">In stock (t)</th>
              <th className="num">In QC (t)</th>
              <th className="w-[22%]">Orders covered</th>
              <th className="num">To produce (t)</th>
              <th>First order without stock</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const share = row.open_tons > 0 ? Math.round((row.covered_tons / row.open_tons) * 100) : null;
              return (
                <tr key={row.group}>
                  <td className="font-medium text-slate-900"><GroupName group={row.group}>{dispOf(row.group, groups)}</GroupName></td>
                  <td className="num">{formatRounded(row.open_tons)}</td>
                  <td className="num">{formatRounded(row.stock_tons)}</td>
                  <td className="num">{formatRounded(row.qc_tons)}</td>
                  <td>
                    {share === null ? <span className="text-slate-500">No open orders</span> : (
                      <span className="flex items-center gap-2.5">
                        <span className="h-2 flex-1 rounded-full bg-ube-100" aria-hidden="true">
                          <span className="block h-2 rounded-full bg-ube-600" style={{ width: `${share}%` }} />
                        </span>
                        <span className="w-10 text-right tabular-nums">{share}%</span>
                      </span>
                    )}
                  </td>
                  <td className="num font-medium text-slate-900">{formatRounded(row.to_produce_tons)}</td>
                  <td className="whitespace-nowrap">{row.first_due ? formatDay(row.first_due) : '–'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
