/** Which reactors make what, and the days on which one product goes over into the next. Pure functions. */

import { formatRounded, formatShortDay } from '@/lib/format';

import { dispOf } from '../grades';
import { PAIRS, type Pair } from '../manualPlan';
import type { DayPart, GradeMeta, OptimizeResult } from '../types';

/** What a pair does without a break: from and to in days, with a part of a day where two products share it. */
export interface Band {
  /** null: the pair stands by */
  grade: string | null;
  from: number;
  to: number;
}

const statusOf = (result: OptimizeResult, pair: Pair, day: number) => result.days[day][pair === 'RX1-2' ? 'p1' : 'p2'];

/** A product with few tons on such a day has to be seen, too. */
const LEAST_SHARE = 0.3;

/** The part of the day that belongs to the first of two products; null on a day with one. */
export function firstShare(parts: DayPart[]): number | null {
  if (parts.length < 2) return null;
  const tons = parts.reduce((sum, p) => sum + p.tons, 0);
  return tons > 0 ? Math.min(1 - LEAST_SHARE, Math.max(LEAST_SHARE, parts[0].tons / tons)) : 0.5;
}

export function bandsOf(result: OptimizeResult, pair: Pair): Band[] {
  const bands: Band[] = [];
  const add = (grade: string | null, from: number, to: number) => {
    const last = bands[bands.length - 1];
    if (last && last.grade === grade && last.to === from) last.to = to;
    else bands.push({ grade, from, to });
  };
  result.days.forEach(({ parts }, day) => {
    const status = statusOf(result, pair, day);
    if (status === 'idle') add(null, day, day + 1);
    if (status !== 'prod' || !parts.length) return;
    const share = firstShare(parts);
    if (share !== null) add(parts[0].grade, day, day + share);
    add(parts[parts.length - 1].grade, day + (share ?? 0), day + 1);
  });
  return bands;
}

/** 'RX1-2', 'all 4 reactors', or one after the other when the pairs change over. */
export function reactorsOf(result: OptimizeResult, from: number, to: number): string {
  const names: string[] = [];
  for (let day = Math.max(0, from); day <= Math.min(to, result.days.length - 1); day += 1) {
    const working = PAIRS.filter((pair) => statusOf(result, pair, day) === 'prod');
    const name = working.length === 2 ? 'all 4 reactors' : working[0];
    if (name && names[names.length - 1] !== name) names.push(name);
  }
  return names.join(', then ');
}

/** '15 Dec makes two products: 100 t of BR150, then 80 t of VCR-412'; null on a day with one product. */
export function twoProducts(result: OptimizeResult, grades: GradeMeta[], day: number): string | null {
  const today = result.days[day];
  if (!today || today.parts.length < 2) return null;
  return `${formatShortDay(today.iso)} makes two products: ${today.parts.map((p) => `${formatRounded(p.tons)} t of ${dispOf(p.grade, grades)}`).join(', then ')}`;
}
