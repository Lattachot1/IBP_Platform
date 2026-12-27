import type { ReadyPlan } from '@/features/plans/api';
import { plural } from '@/lib/format';

import type { PlanSession } from '../../PlanSession';
import { useFirstDay } from '../useChoices';
import { differences } from '../words';
import { MiniPlan } from './choices';

const MOST_LINES = 5;

/** A ready plan to choose: what the orders get, what it looks like, and what it does differently. */
export function PlanOption({ session, plan, title, compared, undone, primary, onUse }: {
  session: PlanSession; plan: ReadyPlan; title?: string;
  /** "6 fewer than now" */
  compared: string;
  /** what the planner has set and does not get */
  undone: string[];
  primary: boolean;
  onUse: () => void;
}) {
  const { grades, rules } = session;
  const { draft, result } = session.plan!;
  const { plan: lines, gone } = differences(result, draft, plan.draft, grades, rules?.cleaning_days);
  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="mb-2 flex items-center gap-3">
        <div className="min-w-0 flex-1">
          {title && <p className="text-[13px] font-medium text-slate-900">{title}</p>}
          <p className="text-[13px] text-slate-700"><strong className="text-[15px] font-semibold text-slate-900">{plural(plan.orders_on_time, 'order')} on time</strong>, {compared}</p>
        </div>
        <button type="button" className={`btn ${primary ? 'btn-primary' : ''}`} onClick={onUse}>Use this plan</button>
      </div>
      <MiniPlan draft={plan.draft} against={draft} from={useFirstDay(session)} label="The runs of this plan; the days that differ from the plan on screen are strong" />
      {undone.map((line) => <p key={line} className="mt-2 text-[13px] font-medium leading-5 text-amber-900">{line}</p>)}
      <ul className="mt-2 list-disc pl-5 text-[13px] leading-5 text-slate-700">
        {lines.slice(0, MOST_LINES).map((line, i) => <li key={line} className={i < gone ? 'font-medium text-rose-800' : undefined}>{line}</li>)}
        {lines.length > MOST_LINES && <li>and {lines.length - MOST_LINES} more</li>}
      </ul>
    </li>
  );
}
