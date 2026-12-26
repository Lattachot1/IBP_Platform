import { GroupName } from '@/components/ui/GroupName';
import { formatDay, formatMonth, formatRounded } from '@/lib/format';

import { dispOf } from '../grades';
import type { GradeMeta, PlanningSection } from '../types';

/** The demand above the orders: how much of it the plan makes in time. */
export function DemandTab({ planning, grades }: { planning: PlanningSection; grades: GradeMeta[] }) {
  if (!planning.forecast.length) {
    return (
      <section className="card px-5 py-8 text-center text-sm text-slate-600" aria-label="Forecast coverage">
        This plan is made for the actual orders only. To plan for orders still to come, change the inputs to orders and forecast.
      </section>
    );
  }
  const names = Object.fromEntries(planning.products.map((p) => [p.material_no, p.description]));
  return (
    <section className="card" aria-label="Forecast coverage">
      <div className="px-5 py-4">
        <h2 className="panel-title">Forecast above the actual orders</h2>
        <p className="panel-note">Stock above a product&apos;s minimum counts towards this demand. A month that runs past the plan counts only with its days inside it.</p>
      </div>
      <div className="max-h-[560px] overflow-auto">
        <table className="data-table">
          <thead className="sticky top-0 z-10">
            <tr>
              <th>Product</th><th>Month</th><th className="num">Demand</th><th className="num">Ordered</th><th className="num">Not ordered yet</th>
              <th className="num">In this plan</th><th>By</th><th className="num">Not made in time</th>
            </tr>
          </thead>
          <tbody>
            {planning.forecast.map((f) => (
              <tr key={`${f.material_no ?? f.group}/${f.month}`}>
                <td><GroupName group={f.group}>{f.material_no ? names[f.material_no] ?? f.material_no : dispOf(f.group, grades)}</GroupName></td>
                <td className="whitespace-nowrap">{formatMonth(f.month)}</td>
                <td className="num">{formatRounded(f.forecast)}</td>
                <td className="num">{formatRounded(f.ordered)}</td>
                <td className="num">{formatRounded(f.not_yet_ordered)}</td>
                <td className="num whitespace-nowrap">
                  {formatRounded(f.to_produce)}{f.share_in_horizon < 1 && <span className="text-slate-500"> ({Math.round(f.share_in_horizon * 100)}%)</span>}
                </td>
                <td className="whitespace-nowrap">{formatDay(f.deadline)}</td>
                <td className={`num ${f.short_tons > 0.5 ? 'font-medium text-rose-700' : ''}`}>{formatRounded(f.short_tons)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
