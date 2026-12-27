import { Undo2 } from 'lucide-react';

import type { ReadyPlan } from '@/features/plans/api';
import { figuresOf } from '@/features/plans/figures';
import { plural } from '@/lib/format';

import { Layer, type Anchor } from '../../designs/Layer';
import { beforeOf } from '../../designs/parts';
import type { PlanSession } from '../../PlanSession';
import type { Pick } from '../pick';
import { useChoices, useFirstDay } from '../useChoices';
import type { RuleLine } from '../words';
import { Waiting } from './choices';
import { undoneWords } from './held';
import { PlanOption } from './PlanOption';
import type { Planner } from './usePlanner';

const SEARCH = { most: 3, seconds: 3 };
const MOST_PLANS = 3;
const MOST_BROKEN = 3;

/** The best plan for the orders, then the ones with fewer changes that are the best among those. The plan before the changes is no repair. */
export function worthALook(plans: ReadyPlan[]): ReadyPlan[] {
  const keyOf = (plan: ReadyPlan) => JSON.stringify(plan.draft.campaigns);
  const real = plans.filter((plan, i) => plan.days_changed > 0 && plans.findIndex((other) => keyOf(other) === keyOf(plan)) === i);
  const sorted = real.sort((a, b) => b.orders_on_time - a.orders_on_time || Math.round(a.late_tons) - Math.round(b.late_tons) || a.days_changed - b.days_changed);
  const front: ReadyPlan[] = [];
  sorted.forEach((plan) => { if (!front.length || plan.days_changed < front[front.length - 1].days_changed) front.push(plan); });
  return front.length <= MOST_PLANS ? front : [front[0], front[Math.floor(front.length / 2)], front[front.length - 1]];
}

/**
 * Plans close to the one on screen that keep the plant rules, with everything
 * the planner has set; if the rules do not allow that, with as much of it as
 * possible. Undefined: still looking.
 */
export function useFixes(session: PlanSession, planner: Planner, broken: boolean): ReadyPlan[] | undefined {
  const { campaigns } = session.plan!.draft;
  const { near } = useChoices(session, broken ? { near: { campaigns, held: planner.held } } : {}, SEARCH);
  return near && worthALook(near.plans);
}

/** Ready plans to choose from: what each one does differently, and what the orders get. */
export function FixIt({ session, pick, planner, broken, fixes, anchor, onClose }: {
  session: PlanSession; pick: Pick; planner: Planner; broken: RuleLine[]; fixes: ReadyPlan[] | undefined; anchor: Anchor; onClose: () => void;
}) {
  const { grades, editor } = session;
  const { result } = session.plan!;
  const firstDay = useFirstDay(session);
  const base = beforeOf(session);
  const then = figuresOf(base ?? result, null).onTime;
  const compared = (n: number) => (n === then ? 'as many as' : `${Math.abs(n - then)} ${n > then ? 'more' : 'fewer'} than`) + (base ? ' before your changes' : ' now');
  return (
    <Layer anchor={anchor} name="fix" label="Plans that keep the plant rules" width={560} onClose={onClose}
      head={<h2 className="text-base font-semibold text-slate-900">{fixes && !fixes.length ? 'No plan close to this one keeps the plant rules' : 'Plans that keep the plant rules'}</h2>}>
      <ul className="mb-3 space-y-1 rounded-lg bg-rose-50 px-3 py-2 text-[13px] leading-[18px]">
        {broken.slice(0, MOST_BROKEN).map((rule) => <li key={rule.text}><span className="font-medium text-rose-800">{rule.text}</span>{rule.hints[0] && <span className="text-slate-700">. {rule.hints[0]}</span>}</li>)}
        {broken.length > MOST_BROKEN && <li className="text-slate-700">and {plural(broken.length - MOST_BROKEN, 'more')}</li>}
      </ul>
      {!fixes ? (
        <p className="flex items-center gap-3 py-2 text-[13px] text-slate-700" role="status"><Waiting className="h-3 w-16" />Looking for plans close to this one</p>
      ) : !fixes.length ? (
        <div className="space-y-3 text-[13px] leading-5 text-slate-700">
          <p>Take back the last change, or try it on other days.</p>
          <button type="button" className="btn btn-primary" onClick={() => { editor.jump('undo'); onClose(); }}><Undo2 className="h-4 w-4" aria-hidden="true" />Undo the last change</button>
        </div>
      ) : (
        <ul className="divide-y divide-slate-200">
          {fixes.map((fix, i) => (
            <PlanOption
              key={i} session={session} plan={fix} primary={i === 0} compared={compared(fix.orders_on_time)}
              title={fixes.length === 1 ? undefined : i === 0 ? 'Best for the orders' : i === fixes.length - 1 ? 'Fewest changes' : 'In between'}
              undone={(fix.undoes ?? []).filter((n) => planner.held[n]).map((n) => undoneWords(result, fix.draft.campaigns, planner.held[n], grades))}
              onUse={() => { const { grade, first } = pick.wish ?? { grade: pick.group, first: firstDay }; planner.repair(fix, grade, first); onClose(); }}
            />
          ))}
        </ul>
      )}
    </Layer>
  );
}
