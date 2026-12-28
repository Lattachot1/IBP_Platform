import { useCallback, useState } from 'react';

import type { HeldRun, PlanChoice, ReadyPlan } from '@/features/plans/api';
import { figuresOf } from '@/features/plans/figures';
import { plural } from '@/lib/format';

import { dispOf } from '../../grades';
import { campaignAt, campaignStarts, normalize, type Draft } from '../../manualPlan';
import type { PlanSession } from '../../PlanSession';
import { runChanges } from '../changes';
import { dayNear, type Pick } from '../pick';
import { useChoices, useFirstDay, type Outcome } from '../useChoices';
import { dates, onTimeWords } from '../words';
import type { Edit, Ground } from './edits';
import { followed, heldIn, hold, isKept, undoneWords } from './held';

const NONE: HeldRun[] = [];
/** px the page is scrolled down when its figures are out of sight */
const FIGURES_GONE = 160;

/** A change that waits for an answer, and the plan it would lead to. */
export interface AskedChange {
  edit: Edit;
  to: ReadyPlan;
}

/** Changes to the plan, and what they set. A later change leaves alone what an earlier one has set, or says that it cannot. */
export function usePlanner(session: PlanSession, pick: Pick) {
  const { plan, origin, rules, grades } = session;
  const [, redraw] = useState(0);
  const [waiting, setWaiting] = useState<(AskedChange & { on: Draft }) | null>(null);
  const firstDay = useFirstDay(session);
  const held = plan && plan.at > 0 ? heldIn(origin?.request, plan.draft.campaigns) : NONE;
  const ground: Ground = { draft: plan?.draft ?? { campaigns: [], cleanings: [], pair_plan: [] }, held, rules, firstDay };

  /** what is set in the plan after a change; and in words what could not stay */
  function remember(next: Draft, { set, own }: { set: Edit['set']; own: Edit['own'] }): string[] {
    const { campaigns } = normalize(next);
    const others = held.filter((run) => !own.includes(run));
    const stay = others.filter((run) => isKept(campaigns, run));
    hold(origin!.request, campaigns, [...stay, ...(set && isKept(campaigns, set) ? [set] : set && !set.there ? [{ ...set, start: false }] : [])].map((run) => followed(campaigns, run)));
    return others.filter((run) => !stay.includes(run)).map((run) => undoneWords(plan!.result, campaigns, run, grades));
  }
  const back = { label: 'Undo', run: () => session.editor.jump('undo') };
  const tell = (undone: string[]) => { if (undone.length) pick.say({ text: `${undone.join('. ')}.`, action: back }); };

  const leave = useCallback(() => setWaiting(null), []);
  return {
    held,
    ground,
    /** the change that waits for an answer; another plan on screen, and the question is over */
    asked: waiting && waiting.on === plan?.draft ? waiting : null,
    leave,
    /** Go on with the plan a change leads to. One that costs other runs something is asked about first, unless the planner is `sure`. Is it done? */
    take(edit: Edit, to: ReadyPlan, sure = false): boolean {
      if (!sure && needsAnswer(session, edit, to)) {
        setWaiting({ edit, to, on: plan!.draft });
        return false;
      }
      setWaiting(null);
      const undone = remember(to.draft, edit);
      const more = to.orders_on_time - figuresOf(plan!.result, null).onTime;
      pick.take(to, edit.grade, edit.day);
      // far down the page nobody sees what the change did
      if (undone.length || window.scrollY <= FIGURES_GONE) tell(undone);
      else pick.say({ text: `Done: ${onTimeWords(more)}.`, action: back });
      return true;
    },
    /** The change as it is, even when it breaks a plant rule. */
    force(edit: Edit) {
      const undone = remember(edit.direct!, edit);
      pick.change(edit.direct!, edit.day, !!edit.set);
      tell(undone);
    },
    /** A plan that repairs broken rules. */
    repair(to: ReadyPlan, grade: string, day: number) {
      const undone = remember(to.draft, { set: null, own: NONE });
      pick.take(to, grade, day);
      tell(undone);
    },
    /** Later changes may move this run again. */
    release(runs: HeldRun[]) {
      hold(origin!.request, plan!.draft.campaigns, held.filter((run) => !runs.includes(run)));
      redraw((n) => n + 1);
    },
  };
}


export type Planner = ReturnType<typeof usePlanner>;

/** What some changes would do, before they are made. */
export function useOutcomes<K extends string>(session: PlanSession, edits: Partial<Record<K, Edit>>, options?: { seconds?: number; first?: boolean }): Partial<Record<K, Outcome>> {
  const choices = Object.fromEntries(Object.entries(edits).map(([key, edit]) => [key, (edit as Edit).choice])) as Partial<Record<K, PlanChoice>>;
  return useChoices(session, choices, options);
}

/** What a change would take back of what was set before. */
export function undoneBy(session: PlanSession, edit: Edit, to: ReadyPlan): string[] {
  const held = edit.choice.held ?? [];
  return (to.undoes ?? []).filter((i) => held[i]).map((i) => undoneWords(session.plan!.result, to.draft.campaigns, held[i], session.grades));
}

/** From so many days on, a run that gets shorter is worth a warning. */
const MANY_DAYS = 2;
const seen = new WeakMap<ReadyPlan, string[]>();

/** Runs that go away or lose days with a change although the planner did not ask for that, in words. */
export function otherLosses(session: PlanSession, edit: Edit, to: ReadyPlan): string[] {
  if (!seen.has(to)) {
    const { draft, result } = session.plan!;
    const meant = edit.direct ? runChanges(draft, edit.direct) : [];
    // the run the change is about, wherever it is now
    const own = dayNear(to.draft, edit.grade, edit.day);
    const { first, days } = runOn(to.draft, own);
    const lost = runChanges(draft, to.draft).flatMap((c) => {
      const name = dispOf(c.grade, session.grades);
      if (c.kind === 'gone') return meant.some((m) => m.kind === 'gone' && m.grade === c.grade && m.from === c.from) ? [] : [`${name} of ${dates(result, c.from, c.to)} is gone`];
      if (c.kind !== 'days' || c.was - c.days < MANY_DAYS) return [];
      const itself = c.grade === edit.grade && c.from <= own && own <= c.to;
      // the run beside it gives the days: that is what longer, or later, means
      const beside = c.to === first - 1 || c.from === first + days;
      // days that another product was put on
      const covered = edit.set?.there && meant.some((m) => m.kind === 'days' && m.grade === c.grade && m.was === c.was && m.days <= c.days);
      return itself || beside || covered ? [] : [`${name} runs ${plural(c.days, 'day')}, was ${c.was}`];
    });
    seen.set(to, lost);
  }
  return seen.get(to)!;
}

/** Another run goes away, one further off gets a good deal shorter, or something the planner has set goes back: such a choice carries a mark, and is asked about first. */
export const needsAnswer = (session: PlanSession, edit: Edit, to: ReadyPlan) =>
  undoneBy(session, edit, to).length > 0 || otherLosses(session, edit, to).length > 0;

/** The run of `draft` that covers a day, and its first day. */
export function runOn(draft: Draft, day: number) {
  const index = campaignAt(draft, day);
  return { index, first: campaignStarts(draft)[index], ...draft.campaigns[index] };
}
