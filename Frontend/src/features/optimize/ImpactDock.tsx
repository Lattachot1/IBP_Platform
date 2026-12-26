import { useState } from 'react';
import { AlertTriangle, ChevronUp, Loader2, Save } from 'lucide-react';

import { Delta } from '@/components/ui/Delta';
import { OrderMoves } from '@/features/plans/OrderMoves';
import { FIGURES, compareFigure, figuresOf, orderMoves } from '@/features/plans/figures';
import type { Economics } from '@/features/prices/api';
import { plural } from '@/lib/format';

import type { PlanSession } from './PlanSession';

/** Stays in view while the plan is edited: what the changes do to orders, output and rules. */
export function ImpactDock({ session, economics, onSave }: { session: PlanSession; economics: Economics | null; onSave: () => void }) {
  const { plan, edited, editor } = session;
  const [open, setOpen] = useState(false);
  if (!plan || (!edited && !plan.error)) return null;

  const base = plan.steps[0].result;
  const before = figuresOf(base, economics);
  const after = figuresOf(plan.result, economics);
  // the value of the late orders follows their tons: it is in the list of orders
  const changed = FIGURES.filter((f) => !['conflicts', 'lateValue'].includes(f.key) && ['better', 'worse'].includes(compareFigure(f, before, after)?.verdict ?? ''));
  const conflicts = plan.result.checks.filter((c) => c.level === 'conflict');
  const moved = orderMoves(base, plan.result).length;

  return (
    <section aria-label="Impact of your changes" className="sticky bottom-3 z-20 mt-4 overflow-hidden rounded-xl border border-slate-300 bg-white shadow-[0_8px_30px_rgba(15,23,42,0.16)] print:hidden">
      {open && moved > 0 && (
        <div className="max-h-[42vh] overflow-auto border-b border-slate-200 px-5 py-3">
          <OrderMoves before={base} after={plan.result} />
        </div>
      )}
      {conflicts.length > 0 && !plan.error && (
        <ul className="space-y-0.5 border-b border-rose-100 bg-rose-50 px-5 py-2 text-[13px] font-medium leading-5 text-rose-800">
          {(open ? conflicts : conflicts.slice(0, 2)).map((c) => (
            <li key={c.text} className="flex gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{c.text}</li>
          ))}
          {!open && conflicts.length > 2 && <li className="pl-6">and {plural(conflicts.length - 2, 'more broken rule')}</li>}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-7 gap-y-2">
          {plan.error ? (
            <span role="alert" className="text-sm font-medium text-rose-700">The change could not be checked: {plan.error}</span>
          ) : changed.length > 0 ? (
            <dl className="flex flex-wrap gap-x-7 gap-y-2">
              {changed.map((f) => (
                <div key={f.key} title={f.hint}>
                  <dt className="text-xs text-slate-600">{f.label}</dt>
                  <dd className="whitespace-nowrap text-sm font-semibold tabular-nums text-slate-900">
                    {f.format(after[f.key]!)} <Delta figure={f.key} before={before} after={after} className="align-[-2px]" />
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <span className="text-sm text-slate-600">Your changes make no difference to the figures.</span>
          )}
          {plan.checking && <span className="inline-flex items-center gap-1.5 text-[13px] text-slate-500"><Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />Checking</span>}
        </div>
        <div className="flex items-center gap-2">
          {(moved > 0 || conflicts.length > 2) && (
            <button type="button" className="btn btn-sm" aria-expanded={open} onClick={() => setOpen(!open)}>
              <ChevronUp className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
              {moved ? `${plural(moved, 'order')} affected` : 'Details'}
            </button>
          )}
          <button type="button" className="btn btn-sm" onClick={() => editor.jump('reset')}>Discard changes</button>
          <button type="button" className="btn btn-sm btn-primary" disabled={!edited || plan.checking} onClick={onSave}>
            <Save className="h-3.5 w-3.5" aria-hidden="true" />Save plan
          </button>
        </div>
      </div>
    </section>
  );
}
