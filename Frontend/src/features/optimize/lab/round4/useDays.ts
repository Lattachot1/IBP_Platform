import { useState } from 'react';

import { formatShortDay, plural } from '@/lib/format';

import { newRunDays } from '../../designs/productView';
import { dispOf } from '../../grades';
import { CLEAN_DAYS, campaignAt, campaignStarts } from '../../manualPlan';
import type { PlanSession } from '../../PlanSession';
import type { Pick } from '../pick';
import { bestOf, useFirstDay, type Outcome } from '../useChoices';
import { cleaningOnShow } from '../useDayChoice';
import { needsOf, ruleLine } from '../words';
import { addEdit, cleaningEdit, moveEdit, vcrEdit, type Edit } from './edits';
import { useHand, useLanding } from './useHand';
import { useOutcomes, type Planner } from './usePlanner';

/** How far a cleaning can be moved at once, in days. */
const FAR = 14;
/** and one that only moves with the VCR products: some of its days take the backend a second */
const FAR_WITH_VCR = 9;
/** the most seconds to look for a plan around such a day that is better for the orders */
const SEARCH_S = 3;

const MOST_REASONS = 2;
/** Days worked out around a run that is dragged. */
const AROUND = 2;

export type DayWhat = 'add' | 'move' | 'clean';

export const aboutRun = (index: number | null, cleaning: Pick['cleaning'] = null) => JSON.stringify([index, cleaning]);

/** Why something is not possible, in a sentence. `needs`: what it takes in general, for when no single rule is to blame. */
export function whyNot(session: PlanSession, outcome: Outcome, needs = ''): string {
  const [check] = outcome.breaks;
  if (!check) return `No plan with it keeps the plant rules. ${needs}`.trim();
  const { text, hints } = ruleLine(check, session.rules, session.grades);
  return `${text}.${hints[0] ? ` ${hints[0]}.` : ''}`;
}

/**
 * Choosing the first day of something: a new run, a run that moves, a cleaning.
 * Each day comes with what it does to the orders, and leads to a plan that keeps
 * the plant rules. The days are chosen with a click, or by dragging.
 */
export function useDays(session: PlanSession, pick: Pick, planner: Planner) {
  const { grades, rules } = session;
  const { draft, result } = session.plan!;
  const firstDay = useFirstDay(session);
  const about = aboutRun(pick.campaign, pick.cleaning);
  const [choosing, setChoosing] = useState<{ what: DayWhat; about: string } | null>(null);
  const open = !pick.overview && choosing?.about === `${pick.group}${about}` ? choosing.what : null;
  /** a run is in the planner's hand */
  const [carried, setCarried] = useState<string | null>(null);

  const shown = cleaningOnShow(session, pick);
  const run = pick.campaign === null ? null : draft.campaigns[pick.campaign];
  const what: DayWhat | null = shown ? 'clean' : open === 'add' ? 'add' : run && (open === 'move' || carried === about) ? 'move' : null;
  const horizon = result.days.length;
  const starts = campaignStarts(draft);
  const length = what === 'clean' ? rules?.cleaning_days ?? CLEAN_DAYS : what === 'move' ? run!.days : newRunDays(rules, pick.group);
  const now = what === 'clean' ? shown!.cleaning.from : what === 'move' ? starts[pick.campaign!] : null;

  const days: number[] = [];
  if (what === 'clean' && now! >= firstDay) {
    const from = shown!.vcr === null ? now! - FAR : Math.max(now! - FAR, starts[shown!.vcr] + 1);
    for (let d = Math.max(firstDay, from); d <= Math.min(horizon - 1, now! + (shown!.vcr === null ? FAR : FAR_WITH_VCR)); d += 1) days.push(d);
  } else if (what === 'add' || (what === 'move' && now! >= firstDay)) {
    for (let d = firstDay; d <= horizon - length; d += 1) days.push(d);
  }
  const editOf = (day: number): Edit => {
    if (what === 'move') return moveEdit(planner.ground, pick.campaign!, day);
    if (what === 'add') return addEdit(planner.ground, day, length, pick.group);
    if (shown!.vcr !== null) return vcrEdit(planner.ground, shown!.vcr, day);
    return cleaningEdit(shown!.cleaning.pair, now!, day, draft.campaigns[campaignAt(draft, day)].grade);
  };
  /** the product is made on all these days already */
  const already = (day: number) => what === 'add' && draft.campaigns[campaignAt(draft, day)].grade === pick.group && campaignAt(draft, day) === campaignAt(draft, day + length - 1);

  const date = (day: number) => formatShortDay(result.days[day].iso);
  const name = dispOf(pick.group, grades);
  const needs = what === 'clean' ? `The other reactors have to work meanwhile, and no pair works more than ${rules?.max_age_days ?? 60} days between two cleanings.` : needsOf(pick.group, rules, grades);
  const thing = what === 'clean' ? 'A cleaning from ' : `${name} from `;

  // another plan on screen, by an undo for instance: the hand is empty
  const hand = useHand(`${about}${session.plan!.at}/${session.plan!.steps.length}`);
  // the days next to the one in hand come first; the letter keeps them in this order
  const middle = hand.at ?? now;
  // while a run is dragged only the days next to it matter
  const asked = days.filter((d) => d !== now && !already(d) && (open !== null || what !== 'move' || hand.dropped || (hand.at !== null && Math.abs(d - hand.at) <= AROUND))).sort((a, b) => (middle === null ? a - b : Math.abs(a - middle) - Math.abs(b - middle) || a - b));
  const edits = Object.fromEntries(asked.map((d) => [`d${d}`, editOf(d)]));
  const answers = useOutcomes(session, edits, { seconds: what === 'clean' && shown!.vcr !== null ? SEARCH_S : 0, first: hand.at !== null });
  function outcome(day: number): Outcome | undefined { return answers[`d${day}`]; }
  const complete = asked.every((d) => outcome(d));
  const best = bestOf(asked.map((d) => [d, outcome(d)]));

  /** Is it done? Some days ask a question first. */
  function choose(day: number): boolean {
    const plan = outcome(day)?.plan;
    if (!plan) return false;
    const { cleaning } = pick;
    setCarried(null);
    const done = planner.take(editOf(day), plan);
    if (done) setChoosing(null);
    if (done && what === 'clean') pick.selectCleaning(cleaning!.pair, cleaning!.nth);
    return done;
  }

  /** why a day is not possible */
  function reason(day: number): string {
    const tried = outcome(day);
    if (what === 'clean' || !tried) return tried ? whyNot(session, tried, needs) : '';
    return result.days[day].wknd ? 'The plant changes products only on working days.' : `No plan with it keeps the plant rules. ${needs}`;
  }
  // the days that say "no", by their reason, the most frequent first
  const refused: { why: string; days: number[] }[] = [];
  if (open && complete) {
    [...asked].sort((a, b) => a - b).filter((d) => !outcome(d)!.plan).forEach((d) => {
      const why = reason(d);
      const same = refused.find((r) => r.why === why);
      if (same) same.days.push(d); else refused.push({ why, days: [d] });
    });
    refused.sort((a, b) => b.days.length - a.days.length);
  }
  const nearest = useLanding(hand, {
    now, values: days,
    possible: (day) => { const o = outcome(day); return o && !!o.plan; },
    onLand(day, wanted) {
      const [tried, edit] = [outcome(wanted), editOf(wanted)];
      setCarried(null);
      const done = day !== now && choose(day);
      if (day === wanted) return;
      const direct = what === 'move' && edit.direct ? { label: `Use ${date(wanted)} anyway`, run: () => planner.force(edit) } : undefined;
      pick.say({ text: `${thing}${date(wanted)} is not possible. ${tried ? `${reason(wanted)} ` : ''}${day === now ? 'It stays where it was.' : done ? `It starts on ${date(day)}, the nearest day that is possible.` : `${date(day)} is the nearest day that is possible.`}`, action: direct });
    },
    onLost: () => pick.say({ text: `The new day of ${what === 'clean' ? 'the cleaning' : name} could not be worked out. It stays where it was.` }),
  });
  return {
    what,
    /** the days are shown to choose from */
    open: open !== null && what === open,
    start: (next: DayWhat) => { hand.empty(); setChoosing({ what: next, about: `${pick.group}${about}` }); },
    cancel: () => { setChoosing(null); setCarried(null); hand.empty(); },
    title: what === 'clean' ? `Cleaning of ${shown!.cleaning.pair}, ${plural(length, 'day')}` : what === 'move' ? `${name}, ${plural(length, 'day')}` : `New run of ${name}, ${plural(length, 'day')}`,
    /** why a day is not possible */
    reason,
    days,
    now,
    length,
    already,
    outcome,
    editOf,
    best,
    /** what all the days together say */
    summary: !complete ? 'Working out every day'
      : !best ? 'No other day is possible.'
        : best[1].onTime > 0 ? `${date(best[0])} brings the most: ${plural(best[1].onTime, 'more order')} on time.`
          : best[1].onTime === 0 ? 'No day brings more orders on time. The days with 0 lose none.'
            : `Every other day costs orders on time. ${date(best[0])} costs the fewest: ${-best[1].onTime}.`,
    /** why some of the days are not possible */
    refused: refused.slice(0, MOST_REASONS),
    choose,
    hand,
    /** the possible day nearest to one; undefined as long as nobody knows */
    nearest,
    /** take a run in hand; its days are worked out from here on */
    carry: (index: number) => setCarried(aboutRun(index)),
    /** the nearest day that can be asked about */
    within: (day: number) => (days.length ? Math.max(days[0], Math.min(days[days.length - 1], day)) : null),
  };
}

export type Days = ReturnType<typeof useDays>;
