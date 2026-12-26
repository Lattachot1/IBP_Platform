import { useMemo, useState, type FormEvent } from 'react';
import { Search } from 'lucide-react';

import { GroupName } from '@/components/ui/GroupName';
import { Modal } from '@/components/ui/Modal';
import type { Catalog, NewOrder, OptimizeResult, OrderChange, PlannedOrder } from '@/features/optimize/types';
import { groupsOfMaterials, orderKey } from '@/features/plans/figures';
import { addDays } from '@/lib/dates';
import { formatRounded, formatShortDay } from '@/lib/format';

const LISTED = 40;

/** Another loading date or other tons for one of the open orders. */
export function ChangeOrderDialog({ result, names, customer, taken, onDone, onClose }: {
  result: OptimizeResult;
  names: (material: string) => string;
  /** where an order goes, e.g. "Germany" */
  customer?: (order: PlannedOrder) => string;
  /** orders that are changed already */
  taken: OrderChange[];
  onDone: (change: OrderChange) => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState('');
  const [order, setOrder] = useState<PlannedOrder | null>(null);
  const [due, setDue] = useState('');
  const [tons, setTons] = useState('');
  const [cancelled, setCancelled] = useState(false);
  const groups = useMemo(() => groupsOfMaterials(result), [result]);
  const words = search.trim().toLowerCase();
  const changed = new Set(taken.map(orderKey));
  /** nothing can load before the plan starts; an order that is overdue already keeps its date */
  const earliest = order && order.due_date < result.start_date ? order.due_date : result.start_date;
  const orders = (result.planning?.orders ?? []).filter((o) => !changed.has(orderKey(o))
    && (!words || [o.order_no, names(o.material_no), groups[o.material_no], customer?.(o)].some((text) => text?.toLowerCase().includes(words))));

  function choose(next: PlannedOrder) {
    setOrder(next);
    setDue(next.due_date);
    setTons(String(next.open_tons));
    setCancelled(false);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!order) return;
    const change: OrderChange = { order_no: order.order_no, item_no: order.item_no };
    if (cancelled) change.tons = 0;
    else {
      if (due !== order.due_date) change.due_date = due;
      if (Number(tons) !== order.open_tons) change.tons = Number(tons);
    }
    if (change.due_date || change.tons !== undefined) onDone(change);
    onClose();
  }

  if (!order) {
    return (
      <Modal title="Which order changes?" onClose={onClose} wide>
        <label className="relative block">
          <span className="sr-only">Search orders</span>
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" aria-hidden="true" />
          <input type="search" className="field w-full pl-9" placeholder="Order number, product or country" autoFocus value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <ul className="mt-3 max-h-[50vh] divide-y divide-slate-100 overflow-auto" aria-label="Open orders">
          {orders.slice(0, LISTED).map((o) => (
            <li key={orderKey(o)}>
              <button type="button" onClick={() => choose(o)} className="grid w-full grid-cols-[130px_minmax(0,1fr)_minmax(0,1fr)_70px_70px] items-center gap-3 rounded px-2 py-2 text-left text-[13px] text-slate-700 hover:bg-slate-50">
                <span className="tabular-nums">{orderKey(o)}</span>
                <GroupName group={groups[o.material_no]}>{names(o.material_no)}</GroupName>
                <span className="truncate text-slate-600">{customer?.(o)}</span>
                <span className="text-right tabular-nums">{formatRounded(o.open_tons)} t</span>
                <span className="text-right">{formatShortDay(o.due_date)}</span>
              </button>
            </li>
          ))}
        </ul>
        {!orders.length && <p className="py-6 text-center text-sm text-slate-600">No open order matches the search</p>}
        {orders.length > LISTED && <p className="pt-2 text-xs text-slate-600">{formatRounded(orders.length - LISTED)} more: type to narrow the list.</p>}
      </Modal>
    );
  }
  return (
    <Modal title={`Order ${orderKey(order)}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-slate-700">
          {names(order.material_no)}, {formatRounded(order.open_tons)} t, loads on {formatShortDay(order.due_date)}{customer?.(order) && `, to ${customer(order)}`}
        </p>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="order-due" className="field-label">New loading date</label>
            <input id="order-due" type="date" required min={earliest} className="field w-full" disabled={cancelled} value={due} onChange={(e) => setDue(e.target.value)} />
          </div>
          <div>
            <label htmlFor="order-tons" className="field-label">Tons</label>
            <input id="order-tons" type="number" required min={0.1} step="any" className="field w-full" disabled={cancelled} value={tons} onChange={(e) => setTons(e.target.value)} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {[-14, -7, 7, 14].map((days) => (
            <button key={days} type="button" className="btn btn-sm" disabled={cancelled || addDays(order.due_date, days) < earliest} onClick={() => setDue(addDays(order.due_date, days))}>
              {Math.abs(days / 7)} {Math.abs(days) === 7 ? 'week' : 'weeks'} {days < 0 ? 'earlier' : 'later'}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={cancelled} onChange={(e) => setCancelled(e.target.checked)} />The customer cancels it
        </label>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="btn" onClick={() => setOrder(null)}>Another order</button>
          <button type="submit" className="btn btn-primary">Try it</button>
        </div>
      </form>
    </Modal>
  );
}

/** An order that is not in the books yet. */
export function NewOrderDialog({ catalog, firstDay, suggestedDue, suggestedProduct, onDone, onClose }: {
  catalog: Catalog;
  /** of the plan: nothing can load before it */
  firstDay: string;
  suggestedDue: string;
  suggestedProduct: string | null;
  onDone: (order: NewOrder) => void;
  onClose: () => void;
}) {
  const products = catalog.groups.flatMap((g) => g.products);
  const [material, setMaterial] = useState(suggestedProduct ?? products[0]?.material_no ?? '');
  const [tons, setTons] = useState('100');
  const [due, setDue] = useState(suggestedDue);
  return (
    <Modal title="New order" onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          onDone({ material_no: material, tons: Number(tons), due_date: due });
          onClose();
        }}
      >
        <div>
          <label htmlFor="new-product" className="field-label">Product</label>
          <select id="new-product" className="field w-full" value={material} onChange={(e) => setMaterial(e.target.value)}>
            {catalog.groups.map((group) => (
              <optgroup key={group.id} label={group.disp}>
                {group.products.map((p) => <option key={p.material_no} value={p.material_no}>{p.description} ({p.material_no})</option>)}
              </optgroup>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="new-tons" className="field-label">Tons</label>
            <input id="new-tons" type="number" required min={0.1} step="any" className="field w-full" value={tons} onChange={(e) => setTons(e.target.value)} />
          </div>
          <div>
            <label htmlFor="new-due" className="field-label">Loading date</label>
            <input id="new-due" type="date" required min={firstDay} className="field w-full" value={due} onChange={(e) => setDue(e.target.value)} />
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary">Try it</button>
        </div>
      </form>
    </Modal>
  );
}
