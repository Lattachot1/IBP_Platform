import { Undo2 } from 'lucide-react';

import type { ReadyPlan } from '@/features/plans/api';
import { figuresOf } from '@/features/plans/figures';
import { plural } from '@/lib/format';

import { Layer, type Anchor } from '../../designs/Layer';
import { beforeOf } from '../../designs/parts';
import { campaignStarts } from '../../manualPlan';
import type { PlanSession } from '../../PlanSession';
import type { Pick } from '../pick';
import { useChoices, useFirstDay } from '../useChoices';
import { differences, type RuleLine } from '../words';
import { MiniPlan, Waiting } from './choices';

const SEARCH = { most: 3, seconds: 3 };
/** Days the run in question may slide when that keeps the rules. */
const SLIDE = 5;
const MOST_PLANS = 3;
const MOST_LINES = 5;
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
 * Plans close to the one on screen that keep the plant rules. They leave the
 * run alone that was changed last: it starts on its day and may get longer, or
 * keeps its length and slides a little. If there is none with it, any plan
 * nearby will do. Undefined: still looking.
 */
export function useFixes(session: PlanSession, pick: Pick, broken: boolean): ReadyPlan[] | undefined {
  const { draft } = session.plan!;
  const { wish } = pick;
  const starts = campaignStarts(draft);
  const there = wish && draft.campaigns.some((c, i) => c.grade === wish.grade && starts[i] === wish.first && c.days === wish.last - wish.first + 1);
  const { campaigns } = draft;
  const wished = useChoices(session, broken && there ? { longer: { campaigns, keep: { ...wish, later: true } }, moved: { campaigns, keep: { ...wish, slide: SLIDE } } } : {}, SEARCH);
  const known = !!wished.longer && !!wished.moved;
  const near = known ? worthALook([...wished.longer!.plans, ...wished.moved!.plans]) : [];
  const free = useChoices(session, broken && (!there || (known && !near.length)) ? { free: { campaigns } } : {}, SEARCH).free;
  if (near.length) return near;
  return free && worthALook(free.plans);
}

/** Ready plans to choose from: what each one does differently, and what the orders get. */
export function FixIt({ session, pick, broken, fixes, anchor, onClose }: {
  session: PlanSession; pick: Pick; broken: RuleLine[]; fixes: ReadyPlan[] | undefined; anchor: Anchor; onClose: () => void;
}) {
  const { grades, rules, editor } = session;
  const { draft, result } = session.plan!;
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
          {fixes.map((fix, i) => {
            const { plan: lines } = differences(result, draft, fix.draft, grades, rules?.cleaning_days);
            return (
              <li key={i} className="py-3 first:pt-0 last:pb-0">
                <div className="mb-2 flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    {fixes.length > 1 && <p className="text-xs text-slate-600">{i === 0 ? 'Best for the orders' : i === fixes.length - 1 ? 'Fewest changes' : 'In between'}</p>}
                    <p className="text-[13px] text-slate-700"><strong className="text-[15px] font-semibold text-slate-900">{plural(fix.orders_on_time, 'order')} on time</strong>, {compared(fix.orders_on_time)}</p>
                  </div>
                  <button type="button" className={`btn ${i === 0 ? 'btn-primary' : ''}`} onClick={() => { const { grade, first } = pick.wish ?? { grade: pick.group, first: firstDay }; pick.take(fix, grade, first); onClose(); }}>Use this plan</button>
                </div>
                <MiniPlan draft={fix.draft} against={draft} from={firstDay} label="The runs of this plan; the days that differ from the plan on screen are strong" />
                <ul className="mt-2 list-disc pl-5 text-[13px] leading-5 text-slate-700">
                  {lines.slice(0, MOST_LINES).map((line) => <li key={line}>{line}</li>)}
                  {lines.length > MOST_LINES && <li>and {lines.length - MOST_LINES} more</li>}
                </ul>
              </li>
            );
          })}
        </ul>
      )}
    </Layer>
  );
}
