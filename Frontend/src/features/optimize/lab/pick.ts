import { useState } from 'react';

import type { ReadyPlan } from '@/features/plans/api';
import { todayIso } from '@/lib/dates';

import { setLength } from '../designs/productView';
import type { Focus } from '../designs/useFocus';
import { campaignAt, campaignStarts, normalize, resizeAndShift, type Draft, type Pair } from '../manualPlan';
import type { PlanSession } from '../PlanSession';
import { dayOfPlan } from './facts';

/** Today as a day of the plan on screen. */
export const useToday = (session: PlanSession): number | null => (session.plan ? dayOfPlan(session.plan.result, todayIso()) : null);

/** The run of a product to look at first: the one that is on or comes next, else its last one. */
export function firstRunOf(draft: Draft, group: string, today: number | null): number | null {
  const starts = campaignStarts(draft);
  const mine = draft.campaigns.flatMap((c, i) => (c.grade === group ? [i] : []));
  return mine.find((i) => starts[i] + draft.campaigns[i].days > (today ?? 0)) ?? mine[mine.length - 1] ?? null;
}

/** A new length for a run. `shift`: the later runs move along; else the next run gives or takes the days. */
export const withLength = (draft: Draft, index: number, days: number, shift: boolean): Draft =>
  (shift && index < draft.campaigns.length - 1 ? resizeAndShift : setLength)(draft, index, days);

/** A day of the run of `grade` that is on `day`, or else of the one nearest to it. */
export function dayNear(draft: Draft, grade: string, day: number): number {
  if (draft.campaigns[campaignAt(draft, day)].grade === grade) return day;
  const starts = campaignStarts(draft).filter((_, i) => draft.campaigns[i].grade === grade);
  return starts.sort((a, b) => Math.abs(a - day) - Math.abs(b - day))[0] ?? day;
}

/** A sentence over the lower edge of the page, about something that just happened. */
export interface Notice {
  text: string;
  action?: { label: string; run: () => void };
  /** it stays until it is closed, or until something else happens */
  stays?: boolean;
}

interface Wish {
  grade: string;
  first: number;
  last: number;
}

/** What the page is about: a run, a product, a cleaning, or every product. */
export function usePick(focus: Focus, draft: Draft | undefined, today: number | null) {
  const [cleaning, setCleaning] = useState<{ pair: Pair; nth: number } | null>(null);
  /** the charts and the orders are about every product; else about the one that is chosen */
  const [all, setAll] = useState(false);
  /** all of them in one chart; else one under the other */
  const [together, setTogether] = useState(true);
  /** and nothing in the plan is chosen: the panel is about every product, too */
  const [overview, setOverview] = useState(false);
  const [shift, setShift] = useState(false);
  const [notice, say] = useState<Notice | null>(null);
  /** the run the last edit was about: a plan that repairs what it broke leaves this run alone */
  const [wish, setWish] = useState<Wish | null>(null);
  const wishFor = (of: Draft, index: number) => { const first = campaignStarts(of)[index]; setWish({ grade: of.campaigns[index].grade, first, last: first + of.campaigns[index].days - 1 }); };
  /** choosing a run or a product ends the look at a cleaning, or at all products */
  const leaving = <A extends unknown[]>(act: (...args: A) => void) => (...args: A) => { setCleaning(null); setOverview(false); say(null); act(...args); };
  return {
    ...focus,
    show: leaving(focus.show),
    selectRun: leaving(focus.selectRun),
    selectGroup: leaving((group: string) => { setAll(false); focus.show(draft ? firstRunOf(draft, group, today) : null, group); }),
    all,
    together,
    setTogether,
    overview,
    /** A run that is chosen after this has its details beside the charts of every product. */
    selectAll: leaving(() => { setAll(true); setOverview(true); }),
    /** `keep`: the run on `day` is what the planner wants; without it, the change is about something that went away */
    change: leaving((next: Draft, day: number, keep = true) => {
      const done = normalize(next);
      if (keep) wishFor(done, campaignAt(done, day));
      else setWish(null);
      focus.change(done, day);
    }),
    /** a run was dropped: it is run `index` of the new plan */
    drop: leaving((done: Draft, index: number) => { wishFor(done, index); focus.show(index, done.campaigns[index].grade); }),
    wish,
    onKey: leaving(focus.onKey),
    /** `nth` counts the cleanings of the pair from the start of the plan */
    cleaning,
    selectCleaning: (pair: Pair, nth: number) => { setOverview(false); setCleaning({ pair, nth }); },
    /** Go on with the plan a choice leads to, and stay on the run it is about. */
    take: leaving((next: ReadyPlan, grade: string, day: number) => focus.change(next.draft, dayNear(next.draft, grade, day), true)),
    notice,
    say,
    shift,
    setShift,
  };
}

export type Pick = ReturnType<typeof usePick>;
