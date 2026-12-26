// One day of a plan as the cockpit shows it. Pure functions.

import type { OptimizeResult, PairStatus } from '@/features/optimize/types';
import { cleaningsOf, runsOf } from '@/features/plans/schedule';
import { addDays } from '@/lib/dates';
import { formatShortDay } from '@/lib/format';

export interface DayFacts {
  iso: string;
  running: { grade: string; tons: number }[];
  tons: number;
  reactors: { id: string; status: PairStatus; grade: string | null }[];
  /** released rubber at the end of the day, in tons */
  stock: number;
  /** through quality control on this day */
  released: number;
  shipped: number;
  /** orders with their loading date on this day */
  toLoad: { orders: number; tons: number; late: number };
  /** what changes next in the plant */
  next: string[];
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

export function dayFacts(result: OptimizeResult, index: number, nameOf: (group: string) => string): DayFacts {
  const day = result.days[index];
  const products = result.planning?.products ?? [];
  const checked = index - (result.planning?.qc_days ?? 0);          // what was made on that day is through quality control now
  const loading = (result.planning?.orders ?? []).filter((o) => o.due_date === day.iso);
  const at = (i: number) => formatShortDay(addDays(result.start_date, i));
  const run = runsOf(result).find((r) => r.start > index);
  const next = run ? [`${nameOf(run.grade)} from ${at(run.start)}`] : [];
  (['p1', 'p2'] as const).forEach((pair, i) => {
    const cleaning = cleaningsOf(result, pair).find((c) => c.start > index);
    if (cleaning) next.push(`${i === 0 ? 'RX1-2' : 'RX3-4'} is cleaned from ${at(cleaning.start)}`);
  });
  return {
    iso: day.iso,
    running: day.parts.filter((part) => part.tons > 0),
    tons: sum(day.parts.map((part) => part.tons)),
    reactors: day.reactors.map((r) => ({ id: r.id, status: r.status, grade: r.status === 'prod' ? r.parts[r.parts.length - 1]?.grade ?? day.main_grade ?? null : null })),
    stock: sum(products.map((p) => p.stock[index] ?? 0)),
    released: sum(products.map((p) => (p.qc_release[index] ?? 0) + (p.produced[checked] ?? 0))),
    shipped: sum(products.map((p) => p.shipped[index] ?? 0)),
    toLoad: { orders: loading.length, tons: sum(loading.map((o) => o.open_tons)), late: loading.filter((o) => o.status === 'late' || o.status === 'not_covered').length },
    next,
  };
}

/** The highest stock of released rubber in the plan. */
export const highestStock = (result: OptimizeResult) =>
  Math.max(0, ...result.days.map((_, i) => sum((result.planning?.products ?? []).map((p) => p.stock[i] ?? 0))));
