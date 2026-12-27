/** Sentences about a plan, in the words of a planner. Pure functions. */

import { isLate, type OrderMove } from '@/features/plans/figures';
import { formatRounded, formatShortDay, plural } from '@/lib/format';

import { beforeOf } from '../designs/parts';
import { shortestRun } from '../designs/productView';
import { dispOf } from '../grades';
import { CLEAN_DAYS, type Draft } from '../manualPlan';
import type { PlanSession } from '../PlanSession';
import type { GradeMeta, OptimizeResult, PlannedOrder, PlantRules } from '../types';
import { cleaningChanges, orderChanges, runChanges, type CleaningChange } from './changes';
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

export interface PlanWords {
  /** runs and cleanings: what is gone first, then what went elsewhere or got shorter */
  plan: string[];
  /** so many of the lines are about what is gone */
  gone: number;
}

export interface ChangeWords extends PlanWords {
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

function planWords(result: OptimizeResult, before: Draft, after: Draft, cleanings: CleaningChange[], grades: GradeMeta[]): PlanWords {
  const name = (grade: string) => dispOf(grade, grades);
  const changes = runChanges(before, after);
  const gone: string[] = [];
  const shorter: string[] = [];
  const words: string[] = [];
  changes.forEach((c) => {
    if (c.kind === 'days') (c.days < c.was ? shorter : words).push(`${name(c.grade)} runs ${plural(c.days, 'day')}, was ${c.was}: ${dates(result, c.from, c.to)}`);
    if (c.kind === 'new') words.push(`${name(c.grade)} added: ${dates(result, c.from, c.to)}, ${plural(c.days, 'day')}`);
    if (c.kind === 'away') shorter.unshift(`${name(c.grade)} moved to ${dates(result, c.from, c.to)}, was ${dates(result, c.wasFrom, c.wasFrom + c.was - 1)}`);
    if (c.kind === 'gone') gone.push(`${name(c.grade)} of ${dates(result, c.from, c.to)} is gone`);
  });
  // runs that only slide along, together
  const moved = new Map<number, string[]>();
  const first = new Map<number, number>();
  changes.forEach((c) => { if (c.kind === 'moved') { moved.set(c.by, [...(moved.get(c.by) ?? []), name(c.grade)]); if (!first.has(c.by)) first.set(c.by, c.from); } });
  moved.forEach((list, by) => { words.push(`${names(list)} ${list.length > 1 ? 'start' : 'starts'} ${plural(Math.abs(by), 'day')} ${by > 0 ? 'later' : 'earlier'}${list.length > 1 ? '' : `, on ${dates(result, first.get(by)!, first.get(by)!)}`}`); });
  cleanings.forEach((c) => {
    if (c.gone) gone.push(`No cleaning of ${c.pair} on ${dates(result, c.from, c.to)} any more`);
    else words.push(`Cleaning of ${c.pair} ${dates(result, c.from, c.to)}${c.was === null ? ', new' : `, was from ${dates(result, c.was, c.was)}`}`);
  });
  return { plan: [...gone, ...shorter, ...words], gone: gone.length };
}

/** What another version of the plan does differently. */
export function differences(result: OptimizeResult, before: Draft, after: Draft, grades: GradeMeta[], cleaningDays = CLEAN_DAYS): PlanWords {
  const facts = (draft: Draft) => draft.cleanings.map((c) => ({ pair: c.pair, from: c.start, to: c.start + cleaningDays - 1, after: 0 }));
  return planWords(result, before, after, cleaningChanges(facts(before), facts(after)), grades);
}

/** What the changes on screen did, compared with the plan the session began with. Null: nothing was changed. */
export function changeWords(session: PlanSession, grades: GradeMeta[]): ChangeWords | null {
  const { plan, origin, rules, productNames } = session;
  const base = beforeOf(session);
  if (!plan || !base) return null;
  const { result } = plan;
  const cleanings = cleaningChanges(cleaningsOf({ result: base, origin, rules }), cleaningsOf({ result, origin, rules }));
  const orders = orderChanges(base, result);
  return {
    ...planWords(result, plan.steps[0].draft, plan.draft, cleanings, grades),
    worse: orders.worse.map((m) => orderWords(m, productNames)),
    better: orders.better.map((m) => orderWords(m, productNames)),
    lost: orders.worse.filter((m) => isLate(m.order) && !(m.before && isLate(m.before))).length,
    won: orders.better.filter((m) => !isLate(m.order) && m.before && isLate(m.before)).length,
  };
}

/** "2 fewer orders on time" */
export const onTimeWords = (more: number) => (more === 0 ? 'as many orders on time' : `${plural(Math.abs(more), more > 0 ? 'more order' : 'fewer order')} on time`);

const either = (list: string[]) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} or ${list[list.length - 1]}`);

export interface RuleLine {
  text: string;
  /** what is allowed instead, or why */
  hints: string[];
}

type RuleShape = [pattern: RegExp, line: (m: RegExpExecArray) => { text: string; hints?: string[] }];

/** The checks of the backend are whole sentences; here they are as short as a line on the screen. What to act on first comes first. */
const RULES: RuleShape[] = [
  [/^(.+?)→(.+?) on (.+) is not an allowed grade change$/, (m) => ({ text: `${m[1]} to ${m[2]} on ${m[3]}: not allowed` })],
  [/^(.+) runs only (.+) from (.+); its shortest run is (.+)$/, (m) => ({ text: `${m[1]} from ${m[3]}: ${m[2]}, needs ${m[4]}` })],
  [/^The VCR campaign from (.+) runs only (.+); .+ at least (.+) together$/, (m) => ({ text: `VCR from ${m[1]}: ${m[2]}, needs ${m[3]}`, hints: ['VCR-412 and VCR-617 count together'] })],
  [/^(.+?)→(.+?) falls on a weekend or holiday \((.+)\)$/, (m) => ({ text: `${m[1]} to ${m[2]} on ${m[3]}: not a working day`, hints: ['The plant changes products only on working days'] })],
  [/^The VCR campaign ends on a weekend or holiday \((.+)\)/, (m) => ({ text: `VCR ends on ${m[1]}: not a working day`, hints: ['The change back to BR150 needs a working day'] })],
  [/^The plan must start with (.+) for (.+): /, (m) => ({ text: `${m[1]} has to run ${m[2]} first`, hints: ['It was on before the plan and has not reached its shortest run'] })],
  [/^RX3-4 must start cleaning on (.+), the first BR day after VCR$/, (m) => ({ text: `RX3-4 has to be cleaned from ${m[1]}`, hints: ['Its cleaning starts as soon as the VCR products end'] })],
  [/^(.+) is being cleaned during the VCR campaign \((.+)\)/, (m) => ({ text: `${m[1]} is cleaned on ${m[2]} while VCR runs`, hints: ['The VCR products need all four reactors'] })],
  [/^Both reactor pairs are being cleaned on (.+);/, (m) => ({ text: `Both reactor pairs are cleaned on ${m[1]}`, hints: ['One of them has to work'] })],
  [/^(.+) has two cleanings that overlap on (.+)$/, (m) => ({ text: `Two cleanings of ${m[1]} overlap on ${m[2]}` })],
  [/^(.+) passes (\d+) production days without a cleaning on (.+)$/, (m) => ({ text: `${m[1]} works more than ${m[2]} days from ${m[3]}`, hints: ['It has to be cleaned before that'] })],
  [/^RX3-4 has run (.+) since its cleaning when VCR starts \((.+)\); the most allowed is (\d+)/, (m) => ({ text: `RX3-4 has worked ${m[1]} when VCR starts, at most ${m[3]}`, hints: ['Clean it earlier'] })],
  [/^RX1-2 age after VCR production is (\d+) days on (.+?)(?: .*)?; it must stay under (\d+)$/, (m) => ({ text: `RX1-2 has worked ${m[1]} days after VCR, at most ${Number(m[3]) - 1}`, hints: ['Clean it before VCR starts'] })],
];

/** What a run of a product takes in general. */
export function needsOf(grade: string, rules: PlantRules | null, grades: GradeMeta[]): string {
  if (!rules) return '';
  const name = (id: string) => dispOf(id, grades);
  const before = rules.transitions.filter(([, to]) => to === grade).map(([from]) => name(from));
  const after = rules.transitions.filter(([from]) => from === grade).map(([, to]) => name(to));
  return `${name(grade)} runs at least ${plural(shortestRun(rules, grade), 'day')}, after ${either(before)}, and before ${either(after)}.`;
}

/** A broken plant rule in few words, and what is allowed instead. */
export function ruleLine(check: string, rules: PlantRules | null, grades: GradeMeta[]): RuleLine {
  for (const [pattern, line] of RULES) {
    const match = pattern.exec(check);
    if (!match) continue;
    const { text, hints = [] } = line(match);
    const [from, to] = [match[1], match[2]].map((disp) => grades.find((g) => g.disp === disp)?.id);
    if (!rules || !/is not an allowed grade change$/.test(check)) return { text, hints };
    const after = rules.transitions.filter(([a]) => a === from).map(([, b]) => dispOf(b, grades));
    const before = rules.transitions.filter(([, b]) => b === to).map(([a]) => dispOf(a, grades));
    return { text, hints: [`After ${match[1]} the plant can make ${either(after)}`, `${match[2]} can only follow ${either(before)}`] };
  }
  return { text: check, hints: [] };
}

/** The broken plant rules of a plan, the ones to act on first at the top. */
export function ruleLines(result: OptimizeResult, rules: PlantRules | null, grades: GradeMeta[]): RuleLine[] {
  const weight = (text: string) => { const at = RULES.findIndex(([pattern]) => pattern.test(text)); return at < 0 ? RULES.length : at; };
  return result.checks
    .filter((c) => c.level === 'conflict')
    .map((c, i) => ({ text: c.text, weight: weight(c.text), i }))
    .sort((a, b) => a.weight - b.weight || a.i - b.i)
    .map(({ text }) => ruleLine(text, rules, grades));
}
