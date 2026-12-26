// A plan's schedule as the charts draw it. Pure functions.

import { mainsFromResult } from '@/features/optimize/manualPlan';
import type { OptimizeResult } from '@/features/optimize/types';
import { daysBetween } from '@/lib/dates';

export interface Run {
  grade: string;
  /** index of the first day */
  start: number;
  days: number;
  tons: number;
}

const tonsOf = (day: OptimizeResult['days'][number]) => day.parts.reduce((sum, part) => sum + part.tons, 0);

/** Days in a row with the same grade. */
export function runsOf(result: OptimizeResult): Run[] {
  const runs: Run[] = [];
  mainsFromResult(result).forEach((grade, i) => {
    const last = runs[runs.length - 1];
    if (last?.grade === grade) {
      last.days += 1;
      last.tons += tonsOf(result.days[i]);
    } else {
      runs.push({ grade, start: i, days: 1, tons: tonsOf(result.days[i]) });
    }
  });
  return runs;
}

export interface Span {
  start: number;
  days: number;
}

function spans(flags: boolean[]): Span[] {
  const out: Span[] = [];
  flags.forEach((flag, i) => {
    if (!flag) return;
    const last = out[out.length - 1];
    if (last && last.start + last.days === i) last.days += 1;
    else out.push({ start: i, days: 1 });
  });
  return out;
}

/** When a reactor pair is being cleaned. */
export const cleaningsOf = (result: OptimizeResult, pair: 'p1' | 'p2') => spans(result.days.map((day) => day[pair] === 'clean'));

/** Days on which a stop or empty butadiene tanks cost output. */
export function lostDays(result: OptimizeResult): Span[] {
  const short = new Set((result.disruptions?.butadiene?.days ?? []).filter((d) => d.short_tons > 0).map((d) => d.iso));
  return spans(result.days.map((day) => short.has(day.iso) || (tonsOf(day) === 0 && (day.p1 === 'stop' || day.p2 === 'stop'))));
}

/** Tons whose loading date has come while they are not ready yet, for each day of the plan. */
export function tonsWaiting(result: OptimizeResult): number[] {
  const waiting = result.days.map(() => 0);
  for (const order of result.planning?.orders ?? []) {
    if (order.status === 'after_horizon') continue;
    const due = Math.max(0, daysBetween(result.start_date, order.due_date));
    const ready = order.ready_date ? daysBetween(result.start_date, order.ready_date) : waiting.length;
    for (let day = due; day < Math.min(ready, waiting.length); day += 1) waiting[day] += order.open_tons;
  }
  return waiting;
}
