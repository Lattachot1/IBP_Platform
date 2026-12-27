/** What an edit did to a plan, in words: runs, cleanings and orders. Pure functions. */

import { orderMoves, type OrderMove } from '@/features/plans/figures';

import { campaignStarts, type Draft } from '../manualPlan';
import type { OptimizeResult } from '../types';
import type { CleaningFact } from './facts';

export type RunChange =
  | { kind: 'days'; grade: string; days: number; was: number; from: number; to: number }
  | { kind: 'new' | 'gone'; grade: string; days: number; from: number; to: number }
  /** it changed places with other runs */
  | { kind: 'away'; grade: string; days: number; was: number; wasFrom: number; from: number; to: number }
  /** the same days, on other dates */
  | { kind: 'moved'; grade: string; by: number; from: number; to: number };

interface Run {
  grade: string;
  days: number;
  from: number;
}

function runsOf(draft: Draft): Run[] {
  const starts = campaignStarts(draft);
  return draft.campaigns.map((c, i) => ({ ...c, from: starts[i] }));
}

/** Which run of the old plan is which run of the new one: the longest common sequence of products, near in time where there is a choice. */
function pairsOf(before: Run[], after: Run[]): [number, number][] {
  const best: number[][] = Array.from({ length: before.length + 1 }, () => Array(after.length + 1).fill(0));
  // a pair counts a little less the further it has moved, so that a run is matched with the one it was
  const worth = (a: Run, b: Run) => (a.grade === b.grade ? 1 - Math.min(0.4, Math.abs(a.from - b.from) / 200) : -1);
  for (let i = before.length - 1; i >= 0; i -= 1) {
    for (let j = after.length - 1; j >= 0; j -= 1) {
      const pair = worth(before[i], after[j]);
      best[i][j] = Math.max(best[i + 1][j], best[i][j + 1], pair > 0 ? pair + best[i + 1][j + 1] : 0);
    }
  }
  const pairs: [number, number][] = [];
  let [i, j] = [0, 0];
  while (i < before.length && j < after.length) {
    const pair = worth(before[i], after[j]);
    if (pair > 0 && Math.abs(best[i][j] - (pair + best[i + 1][j + 1])) < 1e-9) { pairs.push([i, j]); i += 1; j += 1; }
    else if (best[i + 1][j] >= best[i][j + 1]) i += 1;
    else j += 1;
  }
  return pairs;
}

/** Runs that are longer, shorter, new, gone or on other dates, in the order of their days. */
export function runChanges(before: Draft, after: Draft): RunChange[] {
  const [old, now] = [runsOf(before), runsOf(after)];
  const pairs = pairsOf(old, now);
  const kept = new Set(pairs.map(([i]) => i));
  const known = new Map(pairs.map(([i, j]) => [j, i]));
  const out: RunChange[] = [];
  now.forEach((run, j) => {
    const place = { grade: run.grade, from: run.from, to: run.from + run.days - 1 };
    const i = known.get(j);
    if (i === undefined) out.push({ kind: 'new', days: run.days, ...place });
    else if (old[i].days !== run.days) out.push({ kind: 'days', days: run.days, was: old[i].days, ...place });
    else if (old[i].from !== run.from) out.push({ kind: 'moved', by: run.from - old[i].from, ...place });
  });
  old.forEach((run, i) => { if (!kept.has(i)) out.push({ kind: 'gone', grade: run.grade, days: run.days, from: run.from, to: run.from + run.days - 1 }); });
  // a run that is gone while one of the same product is new went elsewhere
  out.forEach((run, i) => {
    if (run.kind !== 'new') return;
    const [left] = out.filter((c): c is Extract<RunChange, { kind: 'new' | 'gone' }> => c.kind === 'gone' && c.grade === run.grade).sort((a, b) => Math.abs(a.from - run.from) - Math.abs(b.from - run.from));
    if (!left) return;
    out[i] = { kind: 'away', grade: run.grade, days: run.days, was: left.days, wasFrom: left.from, from: run.from, to: run.to };
    out.splice(out.indexOf(left), 1);
  });
  // what was taken out comes after what is there now on the same day
  return out.sort((a, b) => a.from - b.from || Number(a.kind === 'gone') - Number(b.kind === 'gone'));
}

export interface CleaningChange {
  pair: string;
  from: number;
  to: number;
  /** its first day before; null for a new one */
  was: number | null;
  gone?: boolean;
}

export function cleaningChanges(before: CleaningFact[], after: CleaningFact[]): CleaningChange[] {
  const out: CleaningChange[] = [];
  ['RX1-2', 'RX3-4'].forEach((pair) => {
    const [old, now] = [before.filter((c) => c.pair === pair), after.filter((c) => c.pair === pair)];
    now.forEach((c, n) => { if (old[n]?.from !== c.from) out.push({ pair, from: c.from, to: c.to, was: old[n]?.from ?? null }); });
    old.slice(now.length).forEach((c) => out.push({ pair, from: c.from, to: c.to, was: c.from, gone: true }));
  });
  return out;
}

export interface OrderChanges {
  /** ready later than before, or not covered any more */
  worse: OrderMove[];
  better: OrderMove[];
}

export function orderChanges(before: OptimizeResult, after: OptimizeResult): OrderChanges {
  const moves = orderMoves(before, after);
  return { worse: moves.filter((m) => m.verdict === 'worse'), better: moves.filter((m) => m.verdict === 'better') };
}
