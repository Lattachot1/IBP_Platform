import { useState } from 'react';

import { GroupName } from '@/components/ui/GroupName';
import { formatRounded } from '@/lib/format';

import { dispOf, gradeColor } from '../grades';
import type { GradeMeta, PlannedProduct, PlanningSection } from '../types';

const sum = (tons: number[]) => tons.reduce((a, b) => a + b, 0);

/** Does the plan touch this product: is it shipped, produced, required or too low in stock? */
export const isInPlan = (p: PlannedProduct) =>
  p.requirement > 0 || p.days_below_min > 0 || sum(p.produced) > 0 || sum(p.shipped) > 0;

/** Projected stock over the plan as a small line, with the minimum as a dashed one. */
export function StockSpark({ product }: { product: PlannedProduct }) {
  const W = 240;
  const H = 36;
  const values = product.stock;
  const top = Math.max(1, product.min_stock, ...values) * 1.08;
  const bottom = Math.min(0, ...values);
  const y = (v: number) => H - ((v - bottom) / (top - bottom)) * H;
  const x = (i: number) => (values.length > 1 ? (i / (values.length - 1)) * W : W / 2);
  return (
    <svg className="block overflow-visible" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img"
      aria-label={`${product.description} stock from ${formatRounded(product.start_stock)} to ${formatRounded(product.end_stock)} t`}>
      <line x1={0} x2={W} y1={y(0)} y2={y(0)} stroke="#cbd5e1" />
      {product.min_stock > 0 && <line x1={0} x2={W} y1={y(product.min_stock)} y2={y(product.min_stock)} stroke="#64748b" strokeDasharray="3 3" />}
      <polyline points={values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')} fill="none" stroke={gradeColor(product.group)} strokeWidth={1.8} />
    </svg>
  );
}

export function StockTab({ planning, grades }: { planning: PlanningSection; grades: GradeMeta[] }) {
  const [showAll, setShowAll] = useState(false);
  const inPlan = planning.products.filter(isInPlan);
  const idle = planning.products.length - inPlan.length;
  return (
    <section className="card" aria-label="Projected stock per product">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div>
          <h2 className="panel-title">Projected stock, after shipments</h2>
          <p className="panel-note">Below zero means that orders are waiting. Output reaches stock {planning.qc_days} days after it is made, once it has left QC.</p>
        </div>
        {idle > 0 && (
          <button type="button" className="btn btn-sm" aria-pressed={showAll} onClick={() => setShowAll(!showAll)}>
            {showAll ? `Hide ${idle} without orders or output` : `Show all ${planning.products.length} products`}
          </button>
        )}
      </div>
      <div className="max-h-[560px] overflow-auto">
        <table className="data-table">
          <thead className="sticky top-0 z-10">
            <tr>
              <th>Product</th><th className="num">First day</th><th>Day by day (dashed: minimum)</th><th className="num">Last day</th>
              <th className="num">Minimum</th><th className="num">Days below it</th><th className="num">Made</th><th className="num">Shipped</th>
            </tr>
          </thead>
          <tbody>
            {(showAll ? planning.products : inPlan).map((p) => (
              <tr key={p.material_no}>
                <td>
                  <GroupName group={p.group}>{p.description}</GroupName>
                  <div className="pl-[18px] text-xs text-slate-500">{dispOf(p.group, grades)}</div>
                </td>
                <td className="num">{formatRounded(p.start_stock)}</td>
                <td><StockSpark product={p} /></td>
                <td className={`num ${p.end_stock < 0 ? 'font-medium text-rose-700' : ''}`}>{formatRounded(p.end_stock)}</td>
                <td className="num">{formatRounded(p.min_stock)}</td>
                <td className={`num ${p.days_below_min ? 'font-medium text-rose-700' : ''}`}>{p.days_below_min}</td>
                <td className="num">{formatRounded(sum(p.produced))}</td>
                <td className="num">{formatRounded(sum(p.shipped))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
