import { useEffect, useState } from 'react';

import type { PlanChoice } from '@/features/plans/api';
import { formatShortDay, plural } from '@/lib/format';

import { newRunDays } from '../designs/productView';
import { dispOf } from '../grades';
import { CLEAN_DAYS, campaignAt, campaignStarts } from '../manualPlan';
import type { PlanSession } from '../PlanSession';
import { afterVcrChoice, daysChoice, moveChoice } from './edits';
import { cleaningsOf, isFixed, type CleaningFact } from './facts';
import type { Pick } from './pick';
import { bestOf, useChoices, useFirstDay, type Outcome } from './useChoices';
import { needsOf } from './words';

/** How far a cleaning can be moved at once, in days. */
const FAR = 14;
/** and one that only moves with the VCR products: some of its days take the backend a second */
const FAR_WITH_VCR = 9;
/** the most seconds to look for a plan around such a day that is better for the orders; the search mostly ends long before */
const SEARCH_S = 3;
/** a cleaning that was dropped does not wait longer than this for its day to be worked out */
const PATIENCE_MS = 25000;

export type DayWhat = 'add' | 'move' | 'clean';

/** The cleaning the page is about, and the VCR run that decides on its first day, if one does. */
export function cleaningOnShow(session: PlanSession, pick: Pick): { cleaning: CleaningFact; vcr: number | null } | null {
  if (!pick.cleaning) return null;
  const { draft, result } = session.plan!;
  const mine = cleaningsOf({ result, origin: session.origin, rules: session.rules }).filter((c) => c.pair === pick.cleaning!.pair);
  const cleaning = mine[Math.min(pick.cleaning.nth, mine.length - 1)];
  if (!cleaning) return null;
  return { cleaning, vcr: isFixed(cleaning, result, session.rules) ? campaignAt(draft, cleaning.from - 1) : null };
}

/**
 * Choosing the first day of something: a new run, a run that moves, a
 * cleaning. Each day comes with what it does to the orders, and leads to a
 * plan that keeps the plant rules.
 */
export function useDayChoice(session: PlanSession, pick: Pick) {
  const { grades, rules } = session;
  const { draft, result } = session.plan!;
  const firstDay = useFirstDay(session);
  const [open, setOpen] = useState<DayWhat | null>(null);
  /** a cleaning was dropped on this day; it goes there as soon as the day is worked out, or to the nearest one that is possible */
  const [dropped, setDropped] = useState<number | null>(null);
  const about = JSON.stringify([pick.group, pick.campaign, pick.cleaning]);
  useEffect(() => { setOpen(null); setDropped(null); }, [about]);

  const shown = cleaningOnShow(session, pick);
  const what: DayWhat | null = shown ? 'clean' : open === 'clean' ? null : open;
  const horizon = result.days.length;
  const starts = campaignStarts(draft);
  const length = what === 'clean' ? rules?.cleaning_days ?? CLEAN_DAYS : what === 'move' ? draft.campaigns[pick.campaign!].days : newRunDays(rules, pick.group);
  const now = what === 'clean' ? shown!.cleaning.from : what === 'move' ? starts[pick.campaign!] : null;

  const days: number[] = [];
  if (what === 'clean' && now! >= firstDay) {
    const from = shown!.vcr === null ? now! - FAR : Math.max(now! - FAR, starts[shown!.vcr] + 1);
    for (let d = Math.max(firstDay, from); d <= Math.min(horizon - 1, now! + (shown!.vcr === null ? FAR : FAR_WITH_VCR)); d += 1) days.push(d);
  } else if (what === 'add' || what === 'move') {
    for (let d = firstDay; d <= horizon - length; d += 1) days.push(d);
  }
  const choiceOf = (day: number): PlanChoice => {
    if (what === 'move') return moveChoice(draft, pick.campaign!, day);
    if (what === 'add') return { keep: daysChoice(draft, day, day + length - 1, pick.group).keep };
    if (shown!.vcr !== null) return afterVcrChoice(draft, shown!.vcr, day, rules);
    return { cleaning: { pair: shown!.cleaning.pair, was: now!, start: day } };
  };
  /** the product is made on all these days already */
  const already = (day: number) => what === 'add' && draft.campaigns[campaignAt(draft, day)].grade === pick.group && campaignAt(draft, day) === campaignAt(draft, day + length - 1);
  // the days near the one it has now, or was dropped on, come first; the letter keeps them in this order
  const middle = dropped ?? now;
  const asked = days.filter((d) => d !== now && !already(d)).sort((a, b) => (middle === null ? a - b : Math.abs(a - middle) - Math.abs(b - middle) || a - b));
  const answers = useChoices(session, Object.fromEntries(asked.map((d) => [`d${d}`, choiceOf(d)])), { seconds: what === 'clean' && shown!.vcr !== null ? SEARCH_S : 0 });
  const outcome = (day: number): Outcome | undefined => answers[`d${day}`];
  const complete = asked.every((d) => outcome(d));
  const best = bestOf(asked.map((d) => [d, outcome(d)]));

  function choose(day: number) {
    const plan = outcome(day)?.plan;
    if (!plan) return;
    const { cleaning } = pick;
    setOpen(null);
    if (what === 'clean') {
      const vcr = shown!.vcr;
      pick.take(plan, draft.campaigns[vcr ?? campaignAt(draft, day)].grade, vcr === null ? day : day - 1);
      pick.selectCleaning(cleaning!.pair, cleaning!.nth);
    } else pick.take(plan, pick.group, day);
  }

  /** The possible day nearest to `day`; undefined as long as nobody knows. */
  function nearest(day: number): number | undefined {
    for (const d of [...days].sort((a, b) => Math.abs(a - day) - Math.abs(b - day) || a - b)) {
      if (d === now) return d;
      if (!outcome(d)) return undefined;
      if (outcome(d)!.plan) return d;
    }
    return now ?? undefined;
  }

  const date = (day: number) => formatShortDay(result.days[day].iso);
  /** where the dropped cleaning goes, once that is known */
  const landing = dropped !== null && shown ? nearest(dropped) : undefined;
  useEffect(() => {
    if (dropped === null || landing === undefined) return;
    setDropped(null);
    if (landing !== now) choose(landing);
    if (landing !== dropped) pick.say({ text: `A cleaning from ${date(dropped)} is not possible. ${landing === now ? 'It stays where it was' : `It starts on ${date(landing)}, the nearest day that is`}.` });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dropped, landing]);
  useEffect(() => {
    if (dropped === null) return;
    const timer = window.setTimeout(() => { setDropped(null); pick.say({ text: 'The new day of the cleaning could not be worked out. It stays where it was.' }); }, PATIENCE_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dropped]);

  const name = dispOf(pick.group, grades);
  return {
    what,
    /** the days are shown to choose from */
    open: open !== null && what === open,
    start: setOpen,
    cancel: () => setOpen(null),
    title: what === 'clean' ? `Cleaning of ${shown!.cleaning.pair}, ${plural(length, 'day')}` : what === 'move' ? `${name}, ${plural(length, 'day')}` : `New run of ${name}, ${plural(length, 'day')}`,
    /** what it takes in general, for a day that is not possible */
    needs: what === 'clean' ? `The other reactors have to work meanwhile, and no pair works more than ${rules?.max_age_days ?? 60} days between two cleanings.` : needsOf(pick.group, rules, grades),
    days,
    now,
    length,
    already,
    outcome,
    complete,
    best,
    /** what all the days together say */
    summary: !complete ? 'Working out every day'
      : !best ? 'No other day is possible.'
        : best[1].onTime > 0 ? `${date(best[0])} brings the most: ${plural(best[1].onTime, 'more order')} on time.`
          : best[1].onTime === 0 ? 'No day brings more orders on time. The days with 0 lose none.'
            : `Every other day costs orders on time. ${date(best[0])} costs the fewest: ${-best[1].onTime}.`,
    choose,
    nearest,
    /** the day a cleaning was dropped on, until it is worked out */
    dropped,
    drop: (day: number) => { if (days.includes(day)) setDropped(day); },
    /** the nearest day that can be asked about */
    within: (day: number) => (days.length ? Math.max(days[0], Math.min(days[days.length - 1], day)) : null),
  };
}

export type DayChoice = ReturnType<typeof useDayChoice>;
