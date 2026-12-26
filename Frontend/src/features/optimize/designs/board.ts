/** What the one-screen board works out: moving a run in two directions, and the days a reactor pair has been used. Pure functions. */

import { agesOf, pairStatus } from '../gantt/timeline';
import {
  campaignStarts, dropPosition, mainsFromResult, moveCampaign, type Draft, type Pair,
} from '../manualPlan';
import type { OptimizeResult, PairStatus, PlantRules } from '../types';

export interface DraggedRun {
  draft: Draft;
  /** where the run is now in the sequence */
  index: number;
}

/**
 * Drag a run by `days` and onto the row of `grade`. A short way slides it: the
 * run before gives or takes the days. Past the middle of a neighbour it changes
 * places with it. Neighbours of one grade are not merged, so the drag can go on.
 */
export function dragRun(draft: Draft, index: number, days: number, grade: string): DraggedRun {
  const to = dropPosition(draft, index, days);
  let campaigns = moveCampaign(draft, index, to).campaigns.map((c) => ({ ...c }));
  let { pair_plan } = moveCampaign(draft, index, to);
  if (to === index && index > 0 && index < draft.campaigns.length - 1) {
    const by = Math.min(campaigns[index + 1].days - 1, Math.max(1 - campaigns[index - 1].days, Math.round(days)));
    campaigns[index - 1].days += by;
    campaigns[index + 1].days -= by;
  }
  campaigns = campaigns.map((c, i) => (i === to ? { ...c, grade } : c));
  pair_plan = pair_plan.map((s) => ({ ...s, offset: Math.min(s.offset, campaigns[s.campaign].days - 1) }));
  return { draft: { ...draft, campaigns, pair_plan }, index: to };
}

export interface ReactorDay {
  status: PairStatus;
  /** production days since the last cleaning, at the start and at the end of the day */
  from: number;
  to: number;
  /** what the pair makes on the day */
  grade: string | null;
}

/** Day by day, what a reactor pair does and how long it has been used since its cleaning. */
export function reactorDays(result: OptimizeResult, pair: Pair, firstAge: number, cleaningDays: number): ReactorDay[] {
  const status = pairStatus(result, pair);
  const ages = agesOf(status, firstAge, cleaningDays);
  const mains = mainsFromResult(result);
  return status.map((today, d) => ({ status: today, from: ages[d], to: ages[d + 1], grade: today === 'prod' ? mains[d] : null }));
}

/** Changes from one run to the next: the day, both grades, and whether the plant allows it. */
export function changesOf(draft: Draft, rules: PlantRules | null) {
  const starts = campaignStarts(draft);
  return draft.campaigns.slice(1).map((c, i) => {
    const from = draft.campaigns[i].grade;
    return {
      day: starts[i + 1], from, to: c.grade,
      allowed: !rules || from === c.grade || rules.transitions.some(([a, b]) => a === from && b === c.grade),
    };
  });
}
