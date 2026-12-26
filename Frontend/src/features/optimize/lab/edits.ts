/** Edits of a plan, and how to ask the backend for the closest plan that keeps the plant rules. Pure functions. */

import type { PlanChoice } from '@/features/plans/api';

import { dragRun } from '../designs/board';
import { lengthLimits, paintDays, setLength, shortestRun } from '../designs/productView';
import { campaignStarts, horizonOf, normalize, type Campaign, type Draft } from '../manualPlan';
import type { PlantRules } from '../types';

/** Days a run may slide when that keeps the rules. */
const SLIDE = 5;

/** The grade of each day. */
export const gradeDays = (campaigns: Campaign[]): string[] => campaigns.flatMap((c) => Array.from({ length: c.days }, () => c.grade));

export function runsOf(days: string[]): Campaign[] {
  const out: Campaign[] = [];
  days.forEach((grade) => {
    const last = out[out.length - 1];
    if (last?.grade === grade) last.days += 1;
    else out.push({ grade, days: 1 });
  });
  return out;
}

/**
 * A new length for a run. When it gets shorter the next run starts earlier.
 * When it gets longer the runs after it give the days they can spare, the
 * nearest first; the last one may be cut by the end of the plan.
 */
export function withDays(draft: Draft, index: number, days: number, rules: PlantRules | null): Draft {
  const last = draft.campaigns.length - 1;
  if (index === last) return setLength(draft, index, days);
  const campaigns = draft.campaigns.map((c) => ({ ...c }));
  const want = Math.max(1, Math.round(days));
  let need = want - campaigns[index].days;
  if (need < 0) campaigns[index + 1].days -= need;
  for (let i = index + 1; need > 0 && i <= last; i += 1) {
    const spare = i === last ? campaigns[i].days : Math.max(0, campaigns[i].days - shortestRun(rules, campaigns[i].grade));
    const gives = Math.min(spare, need);
    campaigns[i].days -= gives;
    need -= gives;
  }
  campaigns[index].days = want - Math.max(0, need);
  return normalize({ ...draft, campaigns, pair_plan: draft.pair_plan.map((s) => ({ ...s, offset: Math.min(s.offset, Math.max(0, campaigns[s.campaign].days - 1)) })) });
}

/** The longest a run can get. */
export const mostDays = (draft: Draft, index: number, rules: PlantRules | null): number =>
  (index === draft.campaigns.length - 1 ? lengthLimits(draft, index).to : withDays(draft, index, horizonOf(draft), rules).campaigns[index].days);

/** Drag a run by some days. The days before `firstDay` are over: a run that has started stays where it is, and nothing goes before it. */
export function slideRun(draft: Draft, index: number, days: number, firstDay: number): { draft: Draft; index: number } {
  const start = campaignStarts(draft)[index];
  if (start < firstDay) return { draft, index };
  const next = dragRun(draft, index, Math.max(firstDay - start, days), draft.campaigns[index].grade);
  const over = (of: Draft) => gradeDays(of.campaigns).slice(0, firstDay).join();
  return over(next.draft) === over(draft) ? next : { draft, index };
}

/** Take a run out, let the later runs close up, and put it in again on another first day. */
export function moveTo(draft: Draft, index: number, day: number): Campaign[] {
  const start = campaignStarts(draft)[index];
  const { grade, days } = draft.campaigns[index];
  const all = gradeDays(draft.campaigns);
  const others = [...all.slice(0, start), ...all.slice(start + days)];
  return runsOf([...others.slice(0, day), ...Array.from({ length: days }, () => grade), ...others.slice(day)]);
}

/** The run with another length. */
export function lengthChoice(draft: Draft, index: number, days: number, rules: PlantRules | null): PlanChoice {
  const { grade } = draft.campaigns[index];
  const { campaigns } = withDays(draft, index, days, rules);
  const first = index === draft.campaigns.length - 1 ? horizonOf(draft) - days : campaignStarts(draft)[index];
  return { campaigns, keep: { grade, first, last: first + days - 1, slide: SLIDE } };
}

/** Another product on the days of the run that are still to come. */
export function productChoice(draft: Draft, index: number, grade: string, firstDay: number): PlanChoice {
  const start = campaignStarts(draft)[index];
  return daysChoice(draft, Math.max(start, firstDay), start + draft.campaigns[index].days - 1, grade);
}

/** A product on some days, whatever was planned there. */
export const daysChoice = (draft: Draft, first: number, last: number, grade: string): PlanChoice =>
  ({ campaigns: paintDays(draft, first, last, grade).campaigns, keep: { grade, first, last, earlier: true, later: true } });

/** The run on another first day. */
export const moveChoice = (draft: Draft, index: number, day: number): PlanChoice =>
  ({ campaigns: moveTo(draft, index, day), keep: { grade: draft.campaigns[index].grade, first: day, last: day + draft.campaigns[index].days - 1 } });

/** The VCR run at `index` ends the day before `day`, and what is cleaned after VCR is cleaned from that day on. */
export function afterVcrChoice(draft: Draft, index: number, day: number, rules: PlantRules | null): PlanChoice {
  const { grade } = draft.campaigns[index];
  const first = campaignStarts(draft)[index];
  const then = (rules?.transitions ?? []).filter(([from, to]) => from === grade && !rules!.vcr_grades.includes(to)).map(([, to]) => to);
  return { campaigns: withDays(draft, index, day - first, rules).campaigns, keep: { grade, first, last: day - 1, then } };
}
