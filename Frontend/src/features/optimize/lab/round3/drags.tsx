import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { AlertTriangle } from 'lucide-react';

import { figuresOf } from '@/features/plans/figures';
import { formatShortDay, plural } from '@/lib/format';

import { dispOf } from '../../grades';
import { campaignStarts, removeCampaign, type Draft, type Pair } from '../../manualPlan';
import type { PlanSession } from '../../PlanSession';
import { mostDays, slideRun, withDays } from '../edits';
import type { Pick } from '../pick';
import type { DayChoice } from '../useDayChoice';
import { dates, ruleLines } from '../words';
import { ChoiceTip, moreOrFewer } from './choices';

/** Pixels before a press becomes a drag. */
const STILL = 4;

/** The shortest a run can get: its days that are over stay. */
export const leastDays = (start: number, firstDay: number) => Math.max(1, firstDay - start);

/** Beside the pointer while a run is dragged: what it becomes, and what that does to the orders and the plant rules. */
export function DragTip({ session, held, firstDay }: { session: PlanSession; held: { what: 'move' | 'resize'; draft: Draft; index: number }; firstDay: number }) {
  const { grades, rules } = session;
  const plan = session.plan!;
  const { result } = plan.steps[plan.at];
  const run = held.draft.campaigns[held.index];
  const from = campaignStarts(held.draft)[held.index];
  if (held.what === 'move' && from < firstDay) {
    return <><div className="font-semibold text-slate-900">This run has started</div><div>Only its end can change: pull its right edge</div></>;
  }
  const [then, now] = [figuresOf(result, null), figuresOf(plan.result, null)];
  const known = new Set(ruleLines(result, rules, grades).map((rule) => rule.text));
  const broken = ruleLines(plan.result, rules, grades).sort((a, b) => Number(known.has(a.text)) - Number(known.has(b.text)));
  return (
    <div className={plan.checking ? 'text-slate-500' : undefined}>
      <div className="font-semibold text-slate-900">{dispOf(run.grade, grades)}, {plural(run.days, 'day')}: {dates(result, from, from + run.days - 1)}</div>
      <div>{plural(now.onTime, 'order')} on time, {moreOrFewer(now.onTime - then.onTime)}</div>
      {broken.length > 0 && (
        <div className="mt-1 flex gap-1.5 border-t border-slate-200 pt-1 font-medium leading-4 text-rose-700">
          <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{broken[0].text}{broken.length > 1 ? `, and ${plural(broken.length - 1, 'more broken rule')}` : ''}</span>
        </div>
      )}
    </div>
  );
}

export interface CleaningInHand {
  pair: Pair;
  nth: number;
  /** its first day in the plan, and the one it is held over */
  from: number;
  day: number;
}

/** Taking a cleaning to another day. It goes to the day it is dropped on, or to the nearest one that is possible. */
export function useCleaningDrag(pick: Pick, choice: DayChoice, onStart: () => void) {
  const [hand, setHand] = useState<(CleaningInHand & { x: number; y: number }) | null>(null);
  const latest = useRef(choice);
  latest.current = choice;
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  /** `dayAt`: the first day of the cleaning for a place of the pointer */
  function take(event: ReactPointerEvent<HTMLElement>, cleaning: Omit<CleaningInHand, 'day'>, dayAt: (e: PointerEvent, dx: number) => number) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const [x0, y0] = [event.clientX, event.clientY];
    let day: number | null = null;
    onStart();
    pick.selectCleaning(cleaning.pair, cleaning.nth);
    const onMove = (e: PointerEvent) => {
      if (day === null && Math.hypot(e.clientX - x0, e.clientY - y0) < STILL) return;
      day = latest.current.within(dayAt(e, e.clientX - x0)) ?? cleaning.from;
      setHand({ ...cleaning, day, x: e.clientX, y: e.clientY });
    };
    const onUp = () => { finish(); if (day !== null && day !== cleaning.from) latest.current.drop(day); };
    const onKey = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') finish(); };
    function finish() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', finish);
      window.removeEventListener('keydown', onKey);
      stop.current = null;
      setHand(null);
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', finish);
    window.addEventListener('keydown', onKey);
    stop.current = finish;
  }
  return { hand, take };
}

export type CleaningDrag = ReturnType<typeof useCleaningDrag>;

/** Beside the pointer while a cleaning is held: what this day does, and where it goes if the day is not possible. */
export function CleaningTip({ session, choice, hand }: { session: PlanSession; choice: DayChoice; hand: CleaningInHand }) {
  const { result } = session.plan!;
  const date = (day: number) => formatShortDay(result.days[day].iso);
  if (!choice.days.length) return <><div className="font-semibold text-slate-900">Cleaning of {hand.pair}</div><div>It has started already and cannot be moved</div></>;
  if (hand.day === hand.from) return <><div className="font-semibold text-slate-900">Cleaning of {hand.pair} from {date(hand.day)}</div><div>As it is now</div></>;
  const outcome = choice.outcome(hand.day);
  const nearest = outcome && !outcome.plan ? choice.nearest(hand.day) : undefined;
  return (
    <>
      <ChoiceTip session={session} title={`Cleaning of ${hand.pair} from ${date(hand.day)}`} outcome={outcome} />
      {nearest !== undefined && <div className="mt-1 font-medium text-slate-900">{nearest === hand.from ? 'It will stay where it is' : `It will go to ${date(nearest)}, the nearest possible day`}</div>}
    </>
  );
}

/** Keys on a run: left and right for its length, with Shift for its place, Delete to take it out. */
export function useRunKeys(session: PlanSession, pick: Pick, firstDay: number) {
  const { rules } = session;
  return (event: KeyboardEvent<HTMLElement>, index: number) => {
    const { draft } = session.plan!;
    const start = campaignStarts(draft)[index];
    const { days } = draft.campaigns[index];
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (event.key === 'Enter' || event.key === ' ') pick.selectRun(index);
    else if (step && event.shiftKey) {
      const next = slideRun(draft, index, step, firstDay);
      if (next.draft !== draft) pick.change(next.draft, campaignStarts(next.draft)[next.index]);
    } else if (step) {
      if (days + step < leastDays(start, firstDay) || days + step > mostDays(draft, index, rules)) return;
      pick.change(withDays(draft, index, days + step, rules), index === draft.campaigns.length - 1 ? start + days - 1 : start);
    } else if (event.key === 'Delete' && start >= firstDay && draft.campaigns.length > 1) pick.change(removeCampaign(draft, index), Math.max(0, start - 1), false);
    else return;
    event.preventDefault();
  };
}
