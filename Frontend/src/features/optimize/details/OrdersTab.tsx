import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';

import { Segmented } from '@/components/ui/Segmented';
import { GroupName } from '@/components/ui/GroupName';
import type { Lane } from '@/features/logistics/api';
import { countryName } from '@/features/logistics/useLanes';
import { groupsOfMaterials, isLate, orderKey } from '@/features/plans/figures';
import { formatRounded, formatShortDay } from '@/lib/format';

import type { OptimizeResult, PlannedOrder } from '../types';

type Filter = 'late' | 'plan' | 'after';

const STATUS: Record<PlannedOrder['status'], { label: string; className: string }> = {
  on_time: { label: 'On time', className: 'bg-emerald-50 text-emerald-800' },
  late: { label: 'Late', className: 'bg-rose-50 text-rose-800' },
  not_covered: { label: 'Not covered', className: 'bg-rose-700 text-white' },
  after_horizon: { label: 'After the plan', className: 'bg-slate-100 text-slate-700' },
};

export function OrderStatus({ status }: { status: PlannedOrder['status'] }) {
  return <span className={`chip ${STATUS[status].className}`}>{STATUS[status].label}</span>;
}

/** When each sales order can ship. */
export function OrdersTab({ result, lanes }: { result: OptimizeResult; lanes: Map<string, Lane> }) {
  const planning = result.planning!;
  const names = useMemo(() => Object.fromEntries(planning.products.map((p) => [p.material_no, p.description])), [planning]);
  const groups = useMemo(() => groupsOfMaterials(result), [result]);
  const lists: Record<Filter, PlannedOrder[]> = {
    late: planning.orders.filter((o) => o.in_horizon && isLate(o)),
    plan: planning.orders.filter((o) => o.in_horizon),
    after: planning.orders.filter((o) => !o.in_horizon),
  };
  const [filter, setFilter] = useState<Filter>(lists.late.length ? 'late' : 'plan');
  const [search, setSearch] = useState('');

  const customer = (o: PlannedOrder) => {
    const lane = o.ship_to ? lanes.get(o.ship_to) : undefined;
    return lane ? `${countryName(lane.country)}${lane.place ? `, ${lane.place}` : ''}` : '';
  };
  const words = search.trim().toLowerCase();
  const rows = lists[filter].filter((o) => !words
    || [o.order_no, names[o.material_no], groups[o.material_no], o.ship_to, customer(o)].some((text) => text?.toLowerCase().includes(words)));

  return (
    <section className="card" aria-label="Sales orders">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
        <Segmented
          label="Orders shown"
          value={filter}
          onChange={setFilter}
          options={[
            { id: 'late', label: `Not on time (${lists.late.length})` },
            { id: 'plan', label: `Due in the plan (${lists.plan.length})` },
            { id: 'after', label: `Due later (${lists.after.length})` },
          ]}
        />
        <label className="relative">
          <span className="sr-only">Search orders</span>
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" aria-hidden="true" />
          <input type="search" className="field w-64 pl-9" placeholder="Order, product or country" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
      </div>
      <div className="max-h-[480px] overflow-auto">
        <table className="data-table">
          <thead className="sticky top-0 z-10">
            <tr>
              <th>Order</th><th>Product</th><th>Ship to</th><th className="num">Open</th><th>Loading date</th><th>Ready</th><th className="num">Late by</th><th>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((o) => (
              <tr key={orderKey(o)}>
                <td className="whitespace-nowrap tabular-nums">{orderKey(o)}</td>
                <td><GroupName group={groups[o.material_no]}>{names[o.material_no] ?? o.material_no}</GroupName></td>
                <td className="whitespace-nowrap">{o.ship_to ?? '-'}{customer(o) && <span className="text-slate-500">, {customer(o)}</span>}</td>
                <td className="num whitespace-nowrap">{o.open_tons.toFixed(1)} t</td>
                <td className="whitespace-nowrap">{formatShortDay(o.due_date)}</td>
                <td className="whitespace-nowrap">{o.ready_date ? formatShortDay(o.ready_date) : '-'}</td>
                <td className="num whitespace-nowrap">{o.late_days ? `${formatRounded(o.late_days)} d` : '-'}</td>
                <td><OrderStatus status={o.status} /></td>
              </tr>
            ))}
            {!rows.length && (
              <tr><td colSpan={8} className="py-8 text-center text-slate-600">
                {words ? 'No order matches the search' : filter === 'late' ? 'Every order due in the plan is ready on its loading date' : 'No orders'}
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="border-t border-slate-100 px-5 py-3 text-xs leading-5 text-slate-600">
        Ready is the first day on which stock, lots leaving QC and planned output cover the order. Orders of the same product are served in the order of their loading dates.
      </p>
    </section>
  );
}
