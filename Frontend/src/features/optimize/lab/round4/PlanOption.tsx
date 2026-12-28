import type { ReadyPlan } from '@/features/plans/api';
import { plural } from '@/lib/format';

import type { PlanSession } from '../../PlanSession';
import { useFirstDay } from '../useChoices';
import { differences } from '../words';
import { DearMark, MiniPlan } from './choices';

const MOST_LINES = 5;

/** A ready plan to choose: what the orders get, what it looks like, and what it does differently. */
export function PlanOption({ session, plan, title, compared, undone, losses = [], primary, onUse }: {
  session: PlanSession; plan: ReadyPlan; title?: string;
  /** "6 fewer than now" */
  compared: string;
  /** what the planner has set and does not get */
  undone: string[];
  /** other runs that go away or get shorter */
  losses?: string[];
  primary: boolean;
  onUse: () => void;
}) {
  const { grades, rules } = session;
  const { draft, result } = session.plan!;
  const { plan: all, gone } = differences(result, draft, plan.draft, grades, rules?.cleaning_days);
  const isLoss = (line: string) => losses.some((loss) => line === loss || line.startsWith(`${loss}:`));
  // what it costs is said once, in big letters
  const lines = all.map((text, i) => ({ text, gone: i < gone })).filter((line) => !isLoss(line.text));
  const costs = [...undone, ...losses.filter((loss) => !undone.some((line) => line.split(',')[0] === loss.split(',')[0]))];
  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="mb-2 flex items-center gap-3">
        <div className="min-w-0 flex-1">
          {title && <p className="text-[13px] font-medium text-slate-900">{title}</p>}
          <p className="text-[13px] text-slate-700"><strong className="text-[15px] font-semibold text-slate-900">{plural(plan.orders_on_time, 'order')} on time</strong>, {compared}</p>
        </div>
        <button type="button" className={`btn ${primary ? 'btn-primary' : ''}`} onClick={onUse}>Use this plan</button>
      </div>
      {costs.map((line) => <p key={line} className="mb-1.5 flex gap-1.5 text-sm font-semibold leading-5 text-slate-900"><DearMark className="mt-0.5 h-4 w-4" />{line}</p>)}
      <MiniPlan draft={plan.draft} against={draft} from={useFirstDay(session)} label="The runs of this plan; the days that differ from the plan on screen are strong" />
      <ul className="mt-2 list-disc pl-5 text-[13px] leading-5 text-slate-700">
        {lines.slice(0, MOST_LINES).map((line) => <li key={line.text} className={line.gone ? 'font-medium text-rose-800' : undefined}>{line.text}</li>)}
        {lines.length > MOST_LINES && <li>and {lines.length - MOST_LINES} more</li>}
      </ul>
    </li>
  );
}
