import { outputByGroup } from '@/features/plans/figures';
import type { Economics } from '@/features/prices/api';
import { formatPrice, formatRounded, formatUsd, signed, signedUsd } from '@/lib/format';

import { dispOf, gradeColor } from '../../grades';
import type { GradeMeta, OptimizeResult } from '../../types';

/** Where the tons and the margin of the plan come from; with a plan to compare, what became more and less. */
export function OutputTable({ result, before, economics, grades }: { result: OptimizeResult; before: OptimizeResult | null; economics: Economics | null; grades: GradeMeta[] }) {
  const now = outputByGroup(result, economics);
  const then = before && outputByGroup(before, economics);
  const none = { tons: 0, margin: 0 };
  const rows = grades.map(({ id }) => ({ id, now: now[id] ?? none, then: then?.[id] ?? none })).filter((row) => row.now.tons > 0 || row.then.tons > 0);
  const sum = (of: 'now' | 'then') => rows.reduce((all, row) => ({ tons: all.tons + row[of].tons, margin: all.margin + row[of].margin }), none);
  const [all, allThen] = [sum('now'), sum('then')];
  const cells = (a: typeof none, b: typeof none) => (
    <>
      <td className="num text-slate-900">{formatRounded(a.tons)}</td>
      {then && <td className="num">{Math.abs(a.tons - b.tons) < 0.5 ? '' : signed(a.tons - b.tons)}</td>}
      {economics && <td className="num">{a.tons > 0 ? formatPrice(a.margin / a.tons) : ''}</td>}
      {economics && <td className="num text-slate-900">{formatUsd(a.margin)}</td>}
      {economics && then && <td className="num">{Math.abs(a.margin - b.margin) < 500 ? '' : signedUsd(a.margin - b.margin)}</td>}
    </>
  );
  return (
    <>
      <p className="mb-3 text-[13px] leading-[18px] text-slate-700">
        {economics && 'The margin is the output at its forecast selling price, minus the butadiene in it. Other costs are not in the client files. '}
        Every ton that is made counts, also one that comes too late for its order: {economics ? 'the margin' : 'the output'} can go up while fewer orders are on time.
      </p>
      <div className="table-scroll">
        <table className="data-table text-[13px]">
          <thead><tr>
            <th>Product</th><th className="num">Tons</th>{then && <th className="num">Change</th>}
            {economics && <><th className="num">Margin per ton</th><th className="num">Margin</th>{then && <th className="num">Change</th>}</>}
          </tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td><span className="inline-flex items-center gap-2 whitespace-nowrap font-medium text-slate-900"><span className="h-3 w-3 rounded-[3px]" style={{ background: gradeColor(row.id) }} aria-hidden="true" />{dispOf(row.id, grades)}</span></td>
                {cells(row.now, row.then)}
              </tr>
            ))}
          </tbody>
          <tfoot><tr className="border-t border-slate-300 font-semibold"><td className="text-slate-900">All products</td>{cells(all, allThen)}</tr></tfoot>
        </table>
      </div>
    </>
  );
}
