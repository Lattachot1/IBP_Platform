/** Every change a planner can make, as a question to the backend and as what it sets for the changes after it. Pure functions. */

import type { HeldRun, PlanChoice } from '@/features/plans/api';

import { paintDays } from '../../designs/productView';
import { campaignStarts, horizonOf, removeCampaign, type Draft, type Pair } from '../../manualPlan';
import type { PlantRules } from '../../types';
import { afterVcrChoice, daysChoice, lengthChoice, moveTo, withDays } from '../edits';
import { isAbout } from './held';

export interface Edit {
  choice: PlanChoice;
  /** the product it is about, and a day of its run afterwards */
  grade: string;
  day: number;
  /** what the planner sets with it */
  set: HeldRun | null;
  /** what was set before and is replaced by it */
  own: HeldRun[];
  /** the plan with the change as it is, whatever the plant rules say */
  direct: Draft | null;
}

export interface Ground {
  draft: Draft;
  held: HeldRun[];
  rules: PlantRules | null;
  /** the days before it are over */
  firstDay: number;
}

/** What was set about the run at `index`. */
export function ownOf({ draft, held }: Pick<Ground, 'draft' | 'held'>, index: number): HeldRun[] {
  const first = campaignStarts(draft)[index];
  const { grade, days } = draft.campaigns[index];
  return held.filter((run) => isAbout(run, grade, first, first + days - 1));
}

const without = (held: HeldRun[], own: HeldRun[]) => held.filter((run) => !own.includes(run));

/** Another length. A first day that was set stays. */
export function lengthEdit(ground: Ground, index: number, days: number): Edit {
  const { draft, held, rules } = ground;
  const { grade, days: now } = draft.campaigns[index];
  const own = ownOf(ground, index);
  const choice = lengthChoice(draft, index, days, rules);
  const { first, last } = choice.keep!;
  const start = index < draft.campaigns.length - 1 && own.some((run) => run.start);
  return {
    choice: { ...choice, held: [...without(held, own), ...(start ? [{ grade, first, last: first, start }] : [])] },
    grade, day: index === draft.campaigns.length - 1 ? horizonOf(draft) - 1 : first,
    set: { grade, first, last, start, least: days > now, most: days < now }, own, direct: withDays(draft, index, days, rules),
  };
}

/** Another first day. The run leaves the days it has. */
export function moveEdit(ground: Ground, index: number, day: number): Edit {
  const { draft, held } = ground;
  const { grade, days } = draft.campaigns[index];
  const own = ownOf(ground, index);
  const place = { grade, first: day, last: day + days - 1 };
  const campaigns = moveTo(draft, index, day);
  return {
    choice: { campaigns, keep: { ...place, was: campaignStarts(draft)[index] }, held: without(held, own) },
    grade, day, set: { ...place, start: true, least: true, most: own.some((run) => run.most) }, own, direct: { ...draft, campaigns, pair_plan: [] },
  };
}

/** A product on some days, whatever was planned there. */
export function daysEdit({ draft, held }: Ground, first: number, last: number, grade: string, own: HeldRun[] = []): Edit {
  return { choice: { ...daysChoice(draft, first, last, grade), held: without(held, own) }, grade, day: first, set: { grade, first, last, there: true }, own, direct: paintDays(draft, first, last, grade) };
}

/** Another product on the days of a run that are still to come. */
export function productEdit(ground: Ground, index: number, grade: string): Edit {
  const start = campaignStarts(ground.draft)[index];
  return daysEdit(ground, Math.max(start, ground.firstDay), start + ground.draft.campaigns[index].days - 1, grade, ownOf(ground, index));
}

/** One more run: the other runs make room for it. */
export function addEdit(ground: Ground, day: number, days: number, grade: string): Edit {
  const edit = daysEdit(ground, day, day + days - 1, grade);
  return { ...edit, choice: { keep: edit.choice.keep, held: ground.held } };
}

/** The VCR run at `index` ends the day before `day`, when the cleaning after VCR starts. */
export function vcrEdit(ground: Ground, index: number, day: number): Edit {
  const { draft, held, rules } = ground;
  const choice = afterVcrChoice(draft, index, day, rules);
  const own = ownOf(ground, index);
  const { grade, first, last } = choice.keep!;
  return { choice: { ...choice, held: without(held, own) }, grade, day: last, set: { grade, first, last, start: true, least: true, most: true }, own, direct: { ...draft, campaigns: choice.campaigns!, pair_plan: [] } };
}

/** Only the cleaning moves; the runs stay as they are. */
export const cleaningEdit = (pair: Pair, was: number, start: number, grade: string): Edit =>
  ({ choice: { cleaning: { pair, was, start } }, grade, day: start, set: null, own: [], direct: null });

/** Without the run: the one before it goes on. */
export function removeEdit(ground: Ground, index: number): Edit {
  const direct = removeCampaign(ground.draft, index);
  return { choice: { campaigns: direct.campaigns }, grade: ground.draft.campaigns[index].grade, day: Math.max(0, campaignStarts(ground.draft)[index] - 1), set: null, own: ownOf(ground, index), direct };
}
