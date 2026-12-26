/** Sentences about a plan, in the words of a planner. Pure functions. */

import { isLate, type OrderMove } from '@/features/plans/figures';
import { formatRounded, formatShortDay, plural } from '@/lib/format';

import { beforeOf } from '../designs/parts';
import { dispOf } from '../grades';
import { mainsFromResult } from '../manualPlan';
import type { PlanSession } from '../PlanSession';
import type { GradeMeta, OptimizeResult, PlannedOrder, PlantRules } from '../types';
import { cleaningChanges, orderChanges, runChanges } from './changes';
import { cleaningsOf } from './facts';

/** '2027-01-04', '2027-01-09' -> '4 to 9 Jan'; one day -> '4 Jan' */
export function span(from: string, to: string): string {
  if (from === to) return formatShortDay(from);
  return from.slice(0, 7) === to.slice(0, 7) ? `${Number(from.slice(8, 10))} to ${formatShortDay(to)}` : `${formatShortDay(from)} to ${formatShortDay(to)}`;
}

/** The dates of two day indexes of a plan. */
export function dates(result: OptimizeResult, from: number, to: number): string {
  const day = (i: number) => result.days[Math.max(0, Math.min(i, result.days.length - 1))].iso;
  return span(day(from), day(to));
}

export const lateness = (o: PlannedOrder) =>
  (o.status === 'late' ? `${plural(o.late_days ?? 0, 'day')} late` : o.status === 'not_covered' ? 'not covered' : 'on time');

const names = (list: string[]) => (list.length < 3 ? list.join(' and ') : `${list[0]}, ${list[1]} and ${list.length - 2} more`);

export interface OrderWords {
  key: string;
  what: string;
  now: string;
  was: string;
  /** from on time to late, or back */
  turned: boolean;
}

export interface ChangeWords {
  /** runs and cleanings */
  plan: string[];
  worse: OrderWords[];
  better: OrderWords[];
  /** orders on time that are late now, and the other way round */
  lost: number;
  won: number;
}

const orderWords = (move: OrderMove, productNames: Record<string, string>): OrderWords => ({
  key: `${move.order.order_no}/${move.order.item_no}`,
  what: `${productNames[move.order.material_no] ?? move.order.material_no}, ${formatRounded(move.order.open_tons)} t for ${formatShortDay(move.order.due_date)}`,
  now: lateness(move.order),
  // "9 days late, was 10"
  was: !move.before ? 'new' : move.before.status === 'late' && move.order.status === 'late' ? String(move.before.late_days ?? 0) : lateness(move.before),
  turned: isLate(move.order) !== (!!move.before && isLate(move.before)),
});

/** What the changes on screen did, compared with the plan the session began with. Null: nothing was changed. */
export function changeWords(session: PlanSession, grades: GradeMeta[]): ChangeWords | null {
  const { plan, origin, rules, productNames } = session;
  const base = beforeOf(session);
  if (!plan || !base) return null;
  const { result } = plan;
  const name = (grade: string) => dispOf(grade, grades);
  const changes = runChanges(plan.steps[0].draft, plan.draft);
  const words: string[] = [];
  changes.forEach((c) => {
    if (c.kind === 'days') words.push(`${name(c.grade)} runs ${plural(c.days, 'day')} instead of ${c.was}: ${dates(result, c.from, c.to)}`);
    if (c.kind === 'new') words.push(`${name(c.grade)} added: ${dates(result, c.from, c.to)}, ${plural(c.days, 'day')}`);
    if (c.kind === 'gone') words.push(`${name(c.grade)} of ${dates(result, c.from, c.to)} taken out`);
  });
  // runs that only slide along, together
  const moved = new Map<number, string[]>();
  changes.forEach((c) => { if (c.kind === 'moved') moved.set(c.by, [...(moved.get(c.by) ?? []), name(c.grade)]); });
  moved.forEach((list, by) => { words.push(`${names(list)} ${list.length > 1 ? 'start' : 'starts'} ${plural(Math.abs(by), 'day')} ${by > 0 ? 'later' : 'earlier'}`); });
  cleaningChanges(cleaningsOf({ result: base, origin, rules }), cleaningsOf({ result, origin, rules })).forEach((c) => {
    words.push(c.gone ? `No cleaning of ${c.pair} on ${dates(result, c.from, c.to)} any more`
      : `Cleaning of ${c.pair} ${dates(result, c.from, c.to)}${c.was === null ? ', new' : `, was from ${dates(result, c.was, c.was)}`}`);
  });
  const orders = orderChanges(base, result);
  return {
    plan: words,
    worse: orders.worse.map((m) => orderWords(m, productNames)),
    better: orders.better.map((m) => orderWords(m, productNames)),
    lost: orders.worse.filter((m) => isLate(m.order) && !(m.before && isLate(m.before))).length,
    won: orders.better.filter((m) => !isLate(m.order) && m.before && isLate(m.before)).length,
  };
}

/** The checks a person has to act on first come first: a change that is not allowed, a run that is too short, then the rest. */
function sortedConflicts(result: OptimizeResult) {
  const weight = (text: string) => (/not an allowed grade change/.test(text) ? 0 : /shortest run|runs only/.test(text) ? 1 : 2);
  return result.checks.filter((c) => c.level === 'conflict').map((c, i) => ({ ...c, i })).sort((a, b) => weight(a.text) - weight(b.text) || a.i - b.i);
}

const either = (list: string[]) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} or ${list[list.length - 1]}`);

export interface RuleLine {
  text: string;
  /** what is allowed instead */
  hints: string[];
}

/** The broken plant rules, the ones to act on first at the top; a change that is not allowed says what is. */
export function ruleLines(result: OptimizeResult, rules: PlantRules | null, grades: GradeMeta[]): RuleLine[] {
  const name = (grade: string) => dispOf(grade, grades);
  const mains = mainsFromResult(result);
  const forbidden = !rules ? [] : mains.flatMap((to, day) => {
    const from = mains[day - 1];
    if (!day || from === to || rules.transitions.some(([a, b]) => a === from && b === to)) return [];
    const after = rules.transitions.filter(([a]) => a === from).map(([, b]) => name(b));
    const before = rules.transitions.filter(([, b]) => b === to).map(([a]) => name(a));
    return [{
      text: `${name(from)} to ${name(to)} on ${formatShortDay(result.days[day].iso)}: not allowed`,
      hints: [`After ${name(from)} the plant can make ${either(after)}`, `${name(to)} can only follow ${either(before)}`],
    }];
  });
  const others = sortedConflicts(result).filter((c) => !forbidden.length || !/not an allowed grade change/.test(c.text));
  return [...forbidden, ...others.map(({ text }) => {
    const change = /^(.+?)→(.+?) falls on a weekend or holiday \((.+)\)$/.exec(text);
    return change ? { text: `${change[1]} to ${change[2]} on ${change[3]}: not a working day`, hints: ['The plant changes products only on working days'] } : { text, hints: [] };
  })];
}
