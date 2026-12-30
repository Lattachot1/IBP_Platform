import { useState } from 'react';
import Link from 'next/link';

import { formatNumber } from '@/lib/format';

import type { GradeMeta, OptimizeResult, PlannedOrder, PlannedProduct, PlanningSection } from '../types';

// Product-level results of a plan built from the planning data
// (use_planning_data): order status, projected stock, forecast coverage.

const STATUS_LABEL: Record<PlannedOrder['status'], string> = {
  on_time: 'On time',
  late: 'Late',
  not_covered: 'Not covered',
  after_horizon: 'After horizon',
};

const slotOf = (grades: GradeMeta[], group: string) => grades.find((g) => g.id === group)?.slot ?? 1;
const dispOf = (grades: GradeMeta[], group: string) => grades.find((g) => g.id === group)?.disp ?? group;

export function PlanningKpiStrip({ planning }: { planning: PlanningSection }) {
  const k = planning.kpis;
  const notOnTime = k.orders_late + k.orders_not_covered;
  return (
    <div className="opt-kpis" aria-label="Order and stock results">
      <div className="opt-tile">
        <div className="opt-lab">Orders on time</div>
        <div className={'opt-val' + (notOnTime ? ' bad' : '')}>
          {k.orders_on_time}<small> / {k.orders_in_horizon}</small>
        </div>
        <div className="opt-foot">{k.orders_late} late · {k.orders_not_covered} not covered in the horizon</div>
      </div>
      <div className="opt-tile">
        <div className="opt-lab">Below minimum stock</div>
        <div className="opt-val">{formatNumber(k.below_min_ton_days)} <small>ton-days</small></div>
        <div className="opt-foot">Σ tons under the minimum × days</div>
      </div>
    </div>
  );
}

type OrderFilter = 'problems' | 'horizon' | 'after';

export function OrderStatusPanel({ planning }: { planning: PlanningSection }) {
  const names = Object.fromEntries(planning.products.map((p) => [p.material_no, p.description]));
  const problems = planning.orders.filter((o) => o.in_horizon && (o.status === 'late' || o.status === 'not_covered'));
  const [filter, setFilter] = useState<OrderFilter>(problems.length ? 'problems' : 'horizon');
  const rows =
    filter === 'problems' ? problems : planning.orders.filter((o) => (filter === 'horizon' ? o.in_horizon : !o.in_horizon));
  const filters: { id: OrderFilter; label: string; count: number }[] = [
    { id: 'problems', label: 'Needs attention', count: problems.length },
    { id: 'horizon', label: 'In plan', count: planning.orders.filter((o) => o.in_horizon).length },
    { id: 'after', label: 'After plan', count: planning.orders.filter((o) => !o.in_horizon).length },
  ];

  return (
    <section className="opt-panel" aria-label="Order status">
      <h2 className="opt-ph">Sales orders</h2>
      <div className="opt-segs" role="tablist">
        {filters.map((f) => (
          <button key={f.id} type="button" role="tab" aria-selected={filter === f.id}
            className={'opt-segbtn' + (filter === f.id ? ' on' : '')} onClick={() => setFilter(f.id)}>
            {f.label} <span className="mono">{f.count}</span>
          </button>
        ))}
      </div>
      <div className="opt-twrap opt-scroll">
        <table className="opt-table">
          <thead>
            <tr>
              <th>Order / item</th>
              <th>Product</th>
              <th className="num">Qty (t)</th>
              <th>Loading date</th>
              <th>Ready date</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={6} className="opt-empty">{filter === 'problems' ? 'Every order due in the horizon ships on time' : 'No orders'}</td></tr>
            ) : (
              rows.map((o) => (
                <tr key={`${o.order_no}/${o.item_no}`}>
                  <td className="mono">{o.order_no}/{o.item_no}</td>
                  <td>{names[o.material_no] ?? o.material_no}</td>
                  <td className="mono num">{formatNumber(o.open_tons)}</td>
                  <td className="mono">{o.due_date}</td>
                  <td className="mono">{o.ready_date ?? '—'}</td>
                  <td><span className={`opt-chip order-${o.status}`}>
                    {STATUS_LABEL[o.status]}
                    {o.status === 'late' && o.late_days != null && ` ${o.late_days} ${o.late_days === 1 ? 'day' : 'days'}`}
                  </span></td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Daily projected stock as a small line chart, with the minimum as a dashed line. */
export function StockSpark({ product, color }: { product: PlannedProduct; color: string }) {
  const W = 220;
  const H = 34;
  const values = product.stock;
  const top = Math.max(1, product.min_stock, ...values) * 1.08;
  const bottom = Math.min(0, ...values);
  const y = (v: number) => H - ((v - bottom) / (top - bottom)) * H;
  const x = (i: number) => (values.length > 1 ? (i / (values.length - 1)) * W : W / 2);
  const points = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return (
    <svg className="opt-spark" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img"
      aria-label={`${product.description} stock from ${formatNumber(product.start_stock)} to ${formatNumber(product.end_stock)} t`}>
      {bottom < 0 && <line x1={0} x2={W} y1={y(0)} y2={y(0)} className="opt-spark-zero" />}
      {product.min_stock > 0 && <line x1={0} x2={W} y1={y(product.min_stock)} y2={y(product.min_stock)} className="opt-spark-min" />}
      <polyline points={points} fill="none" stroke={color} strokeWidth={1.8} />
    </svg>
  );
}

type StockColumn = 'description' | 'start_stock' | 'end_stock' | 'min_stock' | 'days_below_min' | 'producedTotal' | 'shippedTotal';

export function StockProjectionPanel({ planning, grades }: { planning: PlanningSection; grades: GradeMeta[] }) {
  const [query, setQuery] = useState('');
  const [producedOnly, setProducedOnly] = useState(false);
  const [sort, setSort] = useState<{ column: StockColumn; ascending: boolean } | null>(null);
  const search = query.trim().toLowerCase();
  const rows = planning.products.map(p => ({
    ...p,
    producedTotal: p.produced.reduce((a, b) => a + b, 0),
    shippedTotal: p.shipped.reduce((a, b) => a + b, 0),
  })).filter(p => (!producedOnly || p.producedTotal > 0) &&
    [p.description, p.material_no, p.group].some(value => value.toLowerCase().includes(search)));
  if (sort) {
    rows.sort((a, b) => {
      const order = sort.column === 'description'
        ? a.description.localeCompare(b.description)
        : a[sort.column] - b[sort.column];
      return sort.ascending ? order : -order;
    });
  }
  function heading(column: StockColumn, label: string) {
    const active = sort?.column === column;
    return <th scope="col" className={column === 'description' ? '' : 'num'}
      aria-sort={active ? (sort.ascending ? 'ascending' : 'descending') : undefined}>
      <button type="button" onClick={() => setSort({ column, ascending: active ? !sort.ascending : column === 'description' })}>
        {label} <span aria-hidden="true">{active ? (sort.ascending ? '↑' : '↓') : '↕'}</span>
      </button>
    </th>;
  }
  return (
    <section className="opt-panel" aria-label="Projected stock per product">
      <h2 className="opt-ph">Projected stock per product (available after shipments)</h2>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <input type="search" aria-label="Search products" placeholder="Search name, code or grade"
          className="rounded border px-3 py-1.5" value={query} onChange={e => setQuery(e.target.value)} />
        <label className="flex items-center gap-2"><input type="checkbox" checked={producedOnly}
          onChange={e => setProducedOnly(e.target.checked)} />Produced in this plan only</label>
      </div>
      <div className="opt-twrap">
        <table className="opt-table">
          <thead>
            <tr>
              {heading('description', 'Product')}
              {heading('start_stock', 'Start')}
              <th>Day by day (dashed = minimum)</th>
              {heading('end_stock', 'End')}
              {heading('min_stock', 'Min')}
              {heading('days_below_min', 'Days below min')}
              {heading('producedTotal', 'Produced')}
              {heading('shippedTotal', 'Shipped')}
            </tr>
          </thead>
          <tbody>
            {!rows.length && <tr><td colSpan={8} className="opt-empty">No matching products</td></tr>}
            {rows.map((p) => {
              const slot = slotOf(grades, p.group);
              return (
                <tr key={p.material_no}>
                  <td>
                    <span className="opt-gcode">
                      <i className="opt-dot" style={{ background: `var(--s${slot})` }} />
                      {p.description}
                    </span>
                    <div className="opt-subtle">{dispOf(grades, p.group)}</div>
                  </td>
                  <td className="mono num">{formatNumber(p.start_stock)}</td>
                  <td><StockSpark product={p} color={`var(--s${slot})`} /></td>
                  <td className={'mono num' + (p.end_stock < 0 ? ' opt-short' : '')}>{formatNumber(p.end_stock)}</td>
                  <td className="mono num">{formatNumber(p.min_stock)}</td>
                  <td className={'mono num' + (p.days_below_min ? ' opt-short' : '')}>{p.days_below_min}</td>
                  <td className="mono num">{formatNumber(p.producedTotal)}</td>
                  <td className="mono num">{formatNumber(Math.round(p.shippedTotal))}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="opt-railnote">
        Below zero = orders still waiting for stock. Output made in the last {planning.qc_days} days of the plan clears QC after the horizon.
      </p>
    </section>
  );
}

export function ForecastPanel({ planning, grades }: { planning: PlanningSection; grades: GradeMeta[] }) {
  if (planning.forecast.length === 0) {
    return (
      <section className="opt-panel" aria-label="Forecast coverage">
        <h2 className="opt-ph">Demand above actual orders</h2>
        <p className="opt-railnote">Enter a monthly demand total or load forecasts from <Link href="/planning-data">Planning Data</Link> before running the plan.</p>
      </section>
    );
  }
  const productNames = Object.fromEntries(planning.products.map((p) => [p.material_no, p.description]));
  const byProduct = planning.forecast.some((f) => f.material_no);
  return (
    <section className="opt-panel" aria-label="Forecast coverage">
      <h2 className="opt-ph">Demand above actual orders ({byProduct ? 'product' : 'grade'} × month)</h2>
      <div className="opt-twrap">
        <table className="opt-table">
          <thead>
            <tr>
              <th>{byProduct ? 'Product' : 'Group'}</th>
              <th>Month</th>
              <th className="num">Demand</th>
              <th className="num">Ordered</th>
              <th className="num">Not yet ordered</th>
              <th className="num">In this plan</th>
              <th>By</th>
              <th className="num">Short</th>
            </tr>
          </thead>
          <tbody>
            {planning.forecast.map((f) => (
              <tr key={`${f.material_no ?? f.group}/${f.month}`}>
                <td>
                  <span className="opt-gcode">
                    <i className="opt-dot" style={{ background: `var(--s${slotOf(grades, f.group)})` }} />
                    {f.material_no ? productNames[f.material_no] ?? f.material_no : dispOf(grades, f.group)}
                  </span>
                </td>
                <td className="mono">{f.month}{f.source === 'manual' ? ' · manual' : ''}</td>
                <td className="mono num">{formatNumber(f.forecast)}</td>
                <td className="mono num">{formatNumber(f.ordered)}</td>
                <td className="mono num">{formatNumber(f.not_yet_ordered)}</td>
                <td className="mono num">
                  {formatNumber(f.to_produce)}
                  {f.share_in_horizon < 1 && <span className="opt-subtle"> ({Math.round(f.share_in_horizon * 100)}%)</span>}
                </td>
                <td className="mono">{f.deadline}</td>
                <td className={'mono num' + (f.short_tons > 0 ? ' opt-short' : '')}>{formatNumber(f.short_tons)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="opt-railnote">
        Not yet ordered is the part of monthly demand above actual orders.
        Stock above each product&apos;s minimum counts toward that demand.
        A month running past the plan counts only its days inside the plan.
      </p>
    </section>
  );
}

/** The product-level panels below the Gantt, or nothing for a plan made from tons per grade. */
export function PlanningPanels({ view, grades }: { view: OptimizeResult; grades: GradeMeta[] }) {
  const planning = view.planning;
  if (!planning) return null;
  return (
    <>
      <OrderStatusPanel planning={planning} />
      <StockProjectionPanel planning={planning} grades={grades} />
      <ForecastPanel planning={planning} grades={grades} />
    </>
  );
}
