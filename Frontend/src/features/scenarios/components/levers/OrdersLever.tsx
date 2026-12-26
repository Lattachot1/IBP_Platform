import { useState } from 'react';
import { Plus, X } from 'lucide-react';

import type { PlannedOrder } from '@/features/optimize/types';
import { orderKey } from '@/features/plans/figures';
import { addDays, todayIso } from '@/lib/dates';

import { AS_PLANNED, describe, eventDay } from '../../scenario';
import type { ScenarioSession } from '../../ScenarioSession';
import { ChangeOrderDialog, NewOrderDialog } from '../OrderDialogs';
import { Lever } from './Lever';

/** Orders that move, change size, are cancelled or come in. */
export function OrdersLever({ session, customer }: { session: ScenarioSession; customer?: (order: PlannedOrder) => string }) {
  const { base, scenario, change, catalog, words } = session;
  const [dialog, setDialog] = useState<'change' | 'new' | null>(null);
  if (!base || !words) return null;
  const { result } = base;
  const { orderChanges, newOrders } = scenario;
  const changes = [
    ...orderChanges.map((one, i) => ({ key: orderKey(one), text: describe({ ...AS_PLANNED, orderChanges: [one] }, words)[0], remove: () => change({ orderChanges: orderChanges.filter((_, k) => k !== i) }) })),
    ...newOrders.map((one, i) => ({ key: `new-${i}`, text: describe({ ...AS_PLANNED, newOrders: [one] }, words)[0], remove: () => change({ newOrders: newOrders.filter((_, k) => k !== i) }) })),
  ];
  const mostOrdered = [...(result.planning?.products ?? [])].sort((a, b) => b.requirement - a.requirement)[0]?.material_no ?? null;
  return (
    <Lever title="Orders" changed={changes.length > 0} onReset={() => change({ orderChanges: [], newOrders: [] })}>
      {changes.length > 0 && (
        <ul className="mb-3 space-y-1.5">
          {changes.map((item) => (
            <li key={item.key} className="flex items-start justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-[13px] leading-5 text-slate-800">
              {item.text}
              <button type="button" aria-label={`Remove: ${item.text}`} className="rounded p-0.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900" onClick={item.remove}><X className="h-3.5 w-3.5" aria-hidden="true" /></button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-sm" onClick={() => setDialog('change')}>Move or change an order</button>
        <button type="button" className="btn btn-sm" disabled={!catalog} onClick={() => setDialog('new')}><Plus className="h-3.5 w-3.5" aria-hidden="true" />New order</button>
      </div>
      {dialog === 'change' && (
        <ChangeOrderDialog
          result={result} names={words.productName} customer={customer} taken={orderChanges} onClose={() => setDialog(null)}
          onDone={(done) => change({ orderChanges: [...orderChanges, done] })}
        />
      )}
      {dialog === 'new' && catalog && (
        <NewOrderDialog
          catalog={catalog} firstDay={result.start_date} suggestedDue={addDays(eventDay(result, todayIso()), 7)} suggestedProduct={mostOrdered} onClose={() => setDialog(null)}
          onDone={(order) => change({ newOrders: [...newOrders, order] })}
        />
      )}
    </Lever>
  );
}
