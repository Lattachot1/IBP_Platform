import { plural } from '@/lib/format';

import { dispOf } from '../../grades';
import { campaignStarts } from '../../manualPlan';
import type { PlanSession } from '../../PlanSession';
import { mostDays } from '../edits';
import type { Pick } from '../pick';
import { useFirstDay, type Outcome } from '../useChoices';
import { lengthEdit, type Edit } from './edits';
import { aboutRun, whyNot } from './useDays';
import { useHand, useLanding } from './useHand';
import { useOutcomes, type Planner } from './usePlanner';

/** Lengths to choose from, the present one among them. */
const SHOWN = 7;
/** Lengths worked out around the one in hand. */
const AROUND = 2;

/** Another length for the run on show, with what each one does to the orders. */
export function useLengths(session: PlanSession, pick: Pick, planner: Planner) {
  const { rules, grades } = session;
  const { draft } = session.plan!;
  const firstDay = useFirstDay(session);
  const index = pick.cleaning ? null : pick.campaign;
  const run = index === null ? null : draft.campaigns[index];
  const start = index === null ? 0 : campaignStarts(draft)[index];
  /** the days that are over stay */
  const least = run ? Math.max(1, firstDay - start) : 1;
  const most = run ? mostDays(draft, index!, rules) : 0;
  const over = !!run && start + run.days < firstDay;
  const now = run?.days ?? 0;
  const values = over ? [] : Array.from({ length: Math.max(0, most - least + 1) }, (_, i) => least + i);
  /** always as many, wherever the present one is */
  const from = Math.max(least, Math.min(now - (SHOWN - 1) / 2, most - SHOWN + 1));
  const shown = values.filter((d) => d >= from && d < from + SHOWN);

  const hand = useHand(`${aboutRun(index, pick.cleaning)}${session.plan!.at}/${session.plan!.steps.length}`);
  const { at, dropped } = hand;
  const wanted = values.filter((d) => d !== now && (shown.includes(d) || (at !== null && Math.abs(d - at) <= (dropped ? SHOWN : AROUND))));
  // the nearest ones are asked for first; the letter keeps them in this order
  const asked = wanted.sort((a, b) => Math.abs(a - (at ?? now)) - Math.abs(b - (at ?? now)));
  const editOf = (days: number): Edit => lengthEdit(planner.ground, index!, days);
  const answers = useOutcomes(session, Object.fromEntries(asked.map((d) => [`d${d}`, editOf(d)])), { first: at !== null });
  function outcome(days: number): Outcome | undefined { return answers[`d${days}`]; }
  /** Is it done? Some lengths ask a question first. */
  function choose(days: number): boolean {
    const plan = outcome(days)?.plan;
    return !!plan && planner.take(editOf(days), plan);
  }

  const nearest = useLanding(hand, {
    now, values,
    possible: (days) => { const o = outcome(days); return o && !!o.plan; },
    onLand(days, wanted) {
      const [tried, edit] = [outcome(wanted), lengthEdit(planner.ground, index!, wanted)];
      const done = days !== now && choose(days);
      if (days === wanted) return;
      const name = dispOf(run!.grade, grades);
      pick.say({
        text: `${name} cannot run ${plural(wanted, 'day')} here.${tried ? ` ${whyNot(session, tried)}` : ''} ${days === now ? `It still runs ${plural(now, 'day')}.` : done ? `It runs ${plural(days, 'day')}, the nearest length that is possible.` : `${plural(days, 'day')} is the nearest length that is possible.`}`,
        action: { label: `Use ${plural(wanted, 'day')} anyway`, run: () => planner.force(edit) },
      });
    },
    onLost: () => pick.say({ text: 'The new length could not be worked out. The run stays as it was.' }),
  });
  return { index, now, least, most, over, shown, outcome, editOf, hand, nearest, within: (days: number) => Math.max(least, Math.min(most, days)) };
}

export type Lengths = ReturnType<typeof useLengths>;
