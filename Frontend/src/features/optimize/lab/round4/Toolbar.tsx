import { CalendarDays, ChartNoAxesGantt, List } from 'lucide-react';

import { Segmented } from '@/components/ui/Segmented';
import { formatRounded } from '@/lib/format';

import { productView } from '../../designs/productView';
import { dispOf, gradeColor } from '../../grades';
import type { PlanSession } from '../../PlanSession';
import type { Pick } from '../pick';

export type View = 'timeline' | 'calendar' | 'list';

const VIEWS = [
  { id: 'timeline', label: <span className="inline-flex items-center gap-1.5"><ChartNoAxesGantt className="h-4 w-4" aria-hidden="true" />Timeline</span>, hint: 'Every run on one line, with the charts of a product under it' },
  { id: 'calendar', label: <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-4 w-4" aria-hidden="true" />Calendar</span>, hint: 'The same plan week by week' },
  { id: 'list', label: <span className="inline-flex items-center gap-1.5"><List className="h-4 w-4" aria-hidden="true" />List</span>, hint: 'Every run and every cleaning with its dates' },
] as const;

/** How the plan is shown, and which product it is about: in the same place in all views. */
export function Toolbar({ session, pick, view, onView }: { session: PlanSession; pick: Pick; view: View; onView: (view: View) => void }) {
  const { grades } = session;
  const { result } = session.plan!;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
      <Segmented<View> label="Show the plan as" options={VIEWS} value={view} onChange={onView} />
      <div className="grid min-w-0 flex-1 basis-[708px] grid-cols-3 gap-1.5 sm:grid-cols-[repeat(auto-fit,minmax(96px,1fr))]" role="group" aria-label="Product">
        {grades.map(({ id }) => {
          const { lateTons, orders } = productView(result, id);
          const on = pick.group === id && !pick.cleaning;
          return (
            <button key={id} type="button" aria-pressed={on} onClick={() => pick.selectGroup(id)}
              className={`flex min-w-0 items-stretch gap-2 rounded-lg border bg-white py-1 pl-1.5 pr-2 text-left transition-shadow focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ube-600 ${on ? 'border-slate-900 shadow-[0_0_0_1px_#0f172a]' : 'border-slate-300 hover:border-slate-500'}`}>
              <span className="w-1.5 shrink-0 rounded-full" style={{ background: gradeColor(id) }} aria-hidden="true" />
              <span className="min-w-0">
                <span className="block truncate text-[13px] font-semibold leading-[18px] text-slate-900">{dispOf(id, grades)}</span>
                <span className={`block truncate text-xs leading-4 tabular-nums ${lateTons > 0.5 ? 'font-medium text-rose-700' : 'text-slate-700'}`}>{lateTons > 0.5 ? `${formatRounded(lateTons)} t late` : orders.length ? 'on time' : 'no orders'}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
