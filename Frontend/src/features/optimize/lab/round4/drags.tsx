import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';

import { formatShortDay, plural } from '@/lib/format';

import { dispOf } from '../../grades';
import { campaignAt, campaignStarts, horizonOf, type Draft, type Pair } from '../../manualPlan';
import type { PlanSession } from '../../PlanSession';
import type { Pick } from '../pick';
import { useFirstDay } from '../useChoices';
import { ChoiceTip } from './choices';
import { removeEdit } from './edits';
import type { Days } from './useDays';
import type { Lengths } from './useLengths';
import type { Planner } from './usePlanner';

/** Pixels before a press becomes a drag. */
const STILL = 4;

export type Taken = { what: 'move' | 'length'; index: number } | { what: 'clean'; pair: Pair; nth: number };

/** What the views need to change the plan: they show the same things and only place them differently. */
export interface Tools {
  pick: Pick;
  planner: Planner;
  days: Days;
  lengths: Lengths;
}

/**
 * Dragging a run, its end, or a cleaning. The plan with it is on screen as soon
 * as it is worked out; it goes to the place it is dropped on, or to the nearest
 * possible one.
 */
export function useCarry(tools: Tools, onStart: () => void) {
  const [pointer, setPointer] = useState<{ what: Taken['what']; x: number; y: number } | null>(null);
  const latest = useRef(tools);
  latest.current = tools;
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  /** `placeAt`: the first day, or the length, for a place of the pointer */
  function take(event: ReactPointerEvent<HTMLElement>, taken: Taken, placeAt: (e: PointerEvent, dx: number) => number) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const [x0, y0] = [event.clientX, event.clientY];
    let begun = false;
    onStart();
    const { pick, days } = tools;
    days.cancel();
    if (taken.what === 'clean') pick.selectCleaning(taken.pair, taken.nth);
    else pick.selectRun(taken.index);
    if (taken.what === 'move') days.carry(taken.index);
    const mine = () => (taken.what === 'length' ? latest.current.lengths : latest.current.days);
    const onMove = (e: PointerEvent) => {
      // the tips of what lies under the pointer stay away
      e.stopPropagation();
      if (!begun && Math.hypot(e.clientX - x0, e.clientY - y0) < STILL) return;
      begun = true;
      const at = mine().within(placeAt(e, e.clientX - x0));
      if (at !== null && at !== mine().hand.at) mine().hand.hold(at);
      setPointer({ what: taken.what, x: e.clientX, y: e.clientY });
    };
    const onUp = () => {
      finish();
      const { hand, now } = mine();
      if (begun && hand.at !== null && hand.at !== now) hand.drop(hand.at);
      else cancel();
    };
    const cancel = () => { finish(); mine().hand.empty(); if (taken.what === 'move') latest.current.days.cancel(); };
    const onKey = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') cancel(); };
    // before the elements under the pointer: a bar with a tip keeps the event to itself
    function finish() {
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', onKey);
      stop.current = null;
      setPointer(null);
    }
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', onKey);
    stop.current = finish;
  }
  return { pointer, take };
}

export type Carry = ReturnType<typeof useCarry>;

/** The plan with what is in the planner's hand, and the run in it; null with an empty hand. */
export function carried(session: PlanSession, { pick, days, lengths }: Tools): { draft: Draft; index: number; waiting: boolean } | null {
  const { draft } = session.plan!;
  if (days.what === 'move' && days.hand.at !== null) {
    const day = days.hand.at;
    if (day === days.now) return { draft, index: pick.campaign!, waiting: false };
    const next = days.outcome(day)?.plan?.draft ?? days.editOf(day).direct!;
    return { draft: next, index: campaignAt(next, day), waiting: days.hand.dropped };
  }
  if (lengths.index !== null && lengths.hand.at !== null) {
    const length = lengths.hand.at;
    if (length === lengths.now) return { draft, index: lengths.index, waiting: false };
    const next = lengths.outcome(length)?.plan?.draft ?? lengths.editOf(length).direct!;
    const last = lengths.index === draft.campaigns.length - 1;
    return { draft: next, index: campaignAt(next, last ? horizonOf(next) - 1 : campaignStarts(draft)[lengths.index]), waiting: lengths.hand.dropped };
  }
  return null;
}

/** Beside the pointer: what this place does, and where it goes if the place is not possible. */
export function CarryTip({ session, what, tools: { pick, days, lengths } }: { session: PlanSession; what: Taken['what']; tools: Tools }) {
  const { draft, result } = session.plan!;
  const date = (day: number) => formatShortDay(result.days[day].iso);
  if (what === 'length') {
    if (lengths.index === null || lengths.hand.at === null) return null;
    const { at } = lengths.hand;
    const title = `${dispOf(draft.campaigns[lengths.index].grade, session.grades)}, ${plural(at, 'day')}`;
    if (at === lengths.now) return <><div className="font-semibold text-slate-900">{title}</div><div>As it is now</div></>;
    const outcome = lengths.outcome(at);
    const nearest = outcome && !outcome.plan ? lengths.nearest(at) : undefined;
    return (
      <>
        <ChoiceTip session={session} title={title} edit={lengths.editOf(at)} outcome={outcome} />
        {nearest !== undefined && <div className="mt-1 font-medium text-slate-900">{nearest === lengths.now ? 'It will stay as it is' : `It will run ${plural(nearest, 'day')}, the nearest possible length`}</div>}
      </>
    );
  }
  const name = what === 'clean' ? `Cleaning of ${pick.cleaning?.pair}` : dispOf(pick.group, session.grades);
  if (!days.days.length) return <><div className="font-semibold text-slate-900">{name}</div><div>{what === 'clean' ? 'It has started already and cannot be moved' : 'This run has started. Only its end can change: pull its right edge'}</div></>;
  const { at } = days.hand;
  if (at === null) return null;
  const title = `${name} from ${date(at)}`;
  if (at === days.now) return <><div className="font-semibold text-slate-900">{title}</div><div>As it is now</div></>;
  const outcome = days.outcome(at);
  const nearest = outcome && !outcome.plan ? days.nearest(at) : undefined;
  return (
    <>
      <ChoiceTip session={session} title={title} edit={days.editOf(at)} outcome={outcome} needs={days.reason(at)} />
      {nearest !== undefined && <div className="mt-1 font-medium text-slate-900">{nearest === days.now ? 'It will stay where it is' : `It will go to ${date(nearest)}, the nearest possible day`}</div>}
    </>
  );
}

/** Keys on a run: left and right for its length, with Shift for its place, Delete to take it out. The first key takes the run in hand. */
export function useRunKeys(session: PlanSession, { pick, planner, days, lengths }: Tools) {
  const firstDay = useFirstDay(session);
  return (event: KeyboardEvent<HTMLElement>, index: number) => {
    const { draft } = session.plan!;
    const start = campaignStarts(draft)[index];
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (event.key === 'Enter' || event.key === ' ' || (step && (pick.campaign !== index || pick.cleaning))) pick.selectRun(index);
    else if (step && event.shiftKey) {
      if (start < firstDay) return;
      days.carry(index);
      days.hand.drop(start + step, { toward: step });
    } else if (step) {
      const next = lengths.now + step;
      if (next >= lengths.least && next <= lengths.most) lengths.hand.drop(next, { toward: step });
    } else if (event.key === 'Delete' && start >= firstDay && draft.campaigns.length > 1) planner.force(removeEdit(planner.ground, index));
    else return;
    event.preventDefault();
  };
}
