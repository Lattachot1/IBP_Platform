/** Runs the planner has set stay as they were set, until the planner changes them. */

import type { HeldRun } from '@/features/plans/api';
import { plural } from '@/lib/format';

import { dispOf } from '../../grades';
import type { Campaign } from '../../manualPlan';
import type { GradeMeta, OptimizeResult, PlanRequest } from '../../types';
import { dates } from '../words';

interface Place {
  first: number;
  last: number;
}

function placesOf(campaigns: Campaign[], grade: string): Place[] {
  let day = 0;
  return campaigns.flatMap((c) => {
    const place = { first: day, last: day + c.days - 1 };
    day += c.days;
    return c.grade === grade ? [place] : [];
  });
}

/** Where a set run is in a plan: the run of its product that begins nearest to it, as in Backend/optimization/repair.py. */
export function placeOf(campaigns: Campaign[], run: HeldRun): Place | null {
  const places = placesOf(campaigns, run.grade);
  if (run.there) return places.find((p) => p.first <= run.first && p.last >= run.last) ?? null;
  return places.sort((a, b) => Math.abs(a.first - run.first) - Math.abs(b.first - run.first))[0] ?? null;
}

const daysOf = (place: Place) => place.last - place.first + 1;

/** Is it still the way it was set? */
export function isKept(campaigns: Campaign[], run: HeldRun): boolean {
  const place = placeOf(campaigns, run);
  if (!place) return false;
  if (run.there) return true;
  return !((run.start && place.first !== run.first) || (run.least && daysOf(place) < daysOf(run)) || (run.most && daysOf(place) > daysOf(run)));
}

/** The same wish, on the days its run has in this plan. */
export function followed(campaigns: Campaign[], run: HeldRun): HeldRun {
  const place = placeOf(campaigns, run);
  return run.there || !place ? run : { ...run, first: place.first, last: place.first + daysOf(run) - 1 };
}

/** Is this what was set about the run of `grade` from `first` to `last`? */
export const isAbout = (run: HeldRun, grade: string, first: number, last: number) =>
  run.grade === grade && (run.there ? run.first <= last && run.last >= first : run.first === first);

/** A run that ends where the planner has put the cleaning after it: its first and its last day are kept, but nobody has set them. */
export const isForCleaning = (run: HeldRun) => !!(run.start && run.least && run.most);

/** What a later change would take back, in words. */
export function undoneWords(result: OptimizeResult, campaigns: Campaign[], run: HeldRun, grades: GradeMeta[]): string {
  const name = dispOf(run.grade, grades);
  const place = placeOf(campaigns, run);
  if (run.there) return `${name} is not made on all of ${dates(result, run.first, run.last)}, as you had set`;
  if (isForCleaning(run)) return `The cleaning does not start on ${dates(result, run.last + 1, run.last + 1)}, as you had set`;
  if (!place) return `${name} is gone, which you had set`;
  if (run.start && place.first !== run.first) return `${name} starts on ${dates(result, place.first, place.first)}, you had set ${dates(result, run.first, run.first)}`;
  return `${name} runs ${plural(daysOf(place), 'day')}, you had set ${daysOf(run)}`;
}

/** What was set about a run, in words: "5 days", "its first day". */
export function setWords(result: OptimizeResult, run: HeldRun): string {
  if (run.there) return `the days ${dates(result, run.first, run.last)}`;
  const days = run.least && run.most ? plural(daysOf(run), 'day') : run.least ? `at least ${plural(daysOf(run), 'day')}` : run.most ? `at most ${plural(daysOf(run), 'day')}` : '';
  return [run.start && `a start on ${dates(result, run.first, run.first)}`, days].filter(Boolean).join(' and ');
}

const NONE: HeldRun[] = [];
/** by the plan they belong to: after an undo the plan before has its own again */
const kept = new WeakMap<PlanRequest, Map<string, HeldRun[]>>();
const keyOf = (campaigns: Campaign[]) => campaigns.map((c) => `${c.grade} ${c.days}`).join();

export const heldIn = (request: PlanRequest | undefined, campaigns: Campaign[]): HeldRun[] => (request && kept.get(request)?.get(keyOf(campaigns))) ?? NONE;

export function hold(request: PlanRequest, campaigns: Campaign[], runs: HeldRun[]) {
  if (!kept.has(request)) kept.set(request, new Map());
  kept.get(request)!.set(keyOf(campaigns), runs);
}
