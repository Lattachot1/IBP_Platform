import { useState } from 'react';

import { isLate, orderKey, orderMoves } from '@/features/plans/figures';
import { formatRounded, formatShortDay, plural } from '@/lib/format';

import { beforeOf } from '../designs/parts';
import { productView } from '../designs/productView';
import { dispOf } from '../grades';
import type { PlanSession } from '../PlanSession';
import { lateness } from './words';

/** The orders of a product, or of every product, that are late, or that the changes moved; all of them on a click. */
export function Orders({ session, group, most = 6, wide = false }: { session: PlanSession; group: string | null; most?: number; wide?: boolean }) {
  const { productNames, plan } = session;
  const [all, setAll] = useState(false);
  const base = beforeOf(session);
  const view = productView(plan!.result, group);
  const mine = new Set(view.orders.map(orderKey));
  const moves = base ? orderMoves(base, plan!.result).filter((m) => mine.has(orderKey(m.order))) : [];
  const moved = new Set(moves.map((m) => orderKey(m.order)));
  const late = view.orders.filter((o) => isLate(o) && !moved.has(orderKey(o))).sort((a, b) => a.due_date.localeCompare(b.due_date));
  const rows = [
    ...moves.map((m) => ({ order: m.order, was: m.before && lateness(m.before), tone: m.verdict === 'better' ? 'text-emerald-700' : 'text-rose-700' })),
    ...late.map((order) => ({ order, was: null, tone: 'text-rose-700' })),
  ];
  const of = group === null ? '' : ` of ${dispOf(group, session.grades)}`;
  return (
    <div>
      <h3 className="text-[13px] font-semibold text-slate-900">
        {moves.length ? `${plural(moves.length, 'order')}${of} changed by you${late.length ? `, ${late.length} more late` : ''}` : late.length ? `${plural(late.length, 'late order')}${of}` : `Every order${of} is on time`}
      </h3>
      <ul className={`mt-1 text-[13px] ${wide ? 'grid grid-cols-[repeat(auto-fill,minmax(min(100%,270px),1fr))] gap-x-8' : ''}`}>
        {(all ? rows : rows.slice(0, most)).map(({ order, was, tone }) => (
          <li key={orderKey(order)} className="flex items-baseline justify-between gap-3 border-b border-slate-100 py-1.5">
            <span className="min-w-0">
              <span className="block truncate text-slate-900">{productNames[order.material_no] ?? order.material_no}, {formatRounded(order.open_tons)} t</span>
              <span className="text-xs text-slate-600">loads {formatShortDay(order.due_date)}{order.ready_date && isLate(order) ? `, ready ${formatShortDay(order.ready_date)}` : ''}</span>
            </span>
            <span className="shrink-0 text-right">
              <span className={`font-medium ${tone}`}>{lateness(order)}</span>
              {was && <span className="block text-xs text-slate-500">was {was}</span>}
            </span>
          </li>
        ))}
      </ul>
      {rows.length > most && <button type="button" className="link mt-2 text-[13px]" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${rows.length}`}</button>}
    </div>
  );
}
