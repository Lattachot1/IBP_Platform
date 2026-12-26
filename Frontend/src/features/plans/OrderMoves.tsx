import { useState } from 'react';

import { GroupName } from '@/components/ui/GroupName';
import type { OptimizeResult } from '@/features/optimize/types';
import { formatRounded, formatShortDay } from '@/lib/format';

import { groupsOfMaterials, orderKey, orderMoves, type OrderMove } from './figures';

const ready = (order: OrderMove['before']) => (!order ? 'new' : order.ready_date ? formatShortDay(order.ready_date) : 'not covered');

/** The orders whose delivery differs between two plans, the heaviest changes first; more than `limit` of them on request. */
export function OrderMoves({ before, after, limit = Infinity }: { before: OptimizeResult; after: OptimizeResult; limit?: number }) {
  const [all, setAll] = useState(false);
  const moves = orderMoves(before, after);
  const names = Object.fromEntries((after.planning?.products ?? []).map((p) => [p.material_no, p.description]));
  const groups = groupsOfMaterials(after);
  if (!moves.length) return <p className="py-3 text-sm text-slate-600">Every order is ready on the same day as before.</p>;
  const shown = all ? moves : moves.slice(0, limit);
  return (
    <>
      <table className="w-full text-left text-[13px] text-slate-700">
        <thead className="text-xs text-slate-600">
          <tr>
            <th className="py-1.5 pr-4 font-medium">Order</th><th className="py-1.5 pr-4 font-medium">Product</th><th className="py-1.5 pr-4 text-right font-medium">Tons</th>
            <th className="py-1.5 pr-4 font-medium">Loading date</th><th className="py-1.5 pr-4 font-medium">Ready before</th><th className="py-1.5 pr-4 font-medium">Ready now</th><th className="py-1.5 text-right font-medium">Lateness</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {shown.map((move) => (
            <tr key={orderKey(move.order)}>
              <td className="whitespace-nowrap py-1.5 pr-4 tabular-nums">{orderKey(move.order)}</td>
              <td className="py-1.5 pr-4"><GroupName group={groups[move.order.material_no]}>{names[move.order.material_no] ?? move.order.material_no}</GroupName></td>
              <td className="py-1.5 pr-4 text-right tabular-nums">{formatRounded(move.order.open_tons)}</td>
              <td className="whitespace-nowrap py-1.5 pr-4">{formatShortDay(move.order.due_date)}</td>
              <td className="whitespace-nowrap py-1.5 pr-4">{ready(move.before)}</td>
              <td className="whitespace-nowrap py-1.5 pr-4">{ready(move.after)}</td>
              <td className={`whitespace-nowrap py-1.5 text-right font-medium tabular-nums ${move.verdict === 'worse' ? 'text-rose-700' : 'text-emerald-700'}`}>
                {move.days === null ? (move.verdict === 'worse' ? 'no longer covered' : 'covered now') : `${move.days > 0 ? '+' : ''}${formatRounded(move.days)} d`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {moves.length > limit && <button type="button" className="link mt-2 text-xs" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${formatRounded(moves.length)}`}</button>}
    </>
  );
}
