// What a scenario does to a plan, in words. Pure functions.

import { overdueByDay } from '@/features/optimize/gantt/timeline';
import type { OptimizeResult, PlannedOrder } from '@/features/optimize/types';
import { compareFigure, figureInfo, orderKey, type PlanFigures, type Verdict } from '@/features/plans/figures';
import { formatRounded, formatShortDay, formatUsd, plural } from '@/lib/format';

import type { Scenario } from './scenario';

export interface Effect {
  figure: keyof PlanFigures;
  text: string;
  verdict: Verdict;
}

/** `others`: the scenario is about orders of its own, and this is about all the rest. */
const amount: Partial<Record<keyof PlanFigures, (size: number, more: boolean, others: boolean) => string>> = {
  onTime: (n, more, others) => `${formatRounded(n)} ${more ? 'more' : 'fewer'} ${others ? 'of the other orders' : Math.round(n) === 1 ? 'order' : 'orders'} on time`,
  lateTonDays: (_, more, others) => `${others ? 'other ' : ''}late orders wait ${more ? 'longer' : 'less'}`,
  production: (n, more) => `${formatRounded(n)} t ${more ? 'more' : 'less'} output`,
  forecastShort: (n, more) => `${formatRounded(n)} t ${more ? 'more' : 'less'} of the forecast left open`,
  margin: (n, more) => `${formatUsd(n)} ${more ? 'more' : 'less'} margin`,
  changeovers: (n, more) => `${formatRounded(n)} ${more ? 'more' : 'fewer'} changeover ${Math.round(n) === 1 ? 'day' : 'days'}`,
  conflicts: (n, more) => (more ? `breaks ${plural(n, 'plant rule')}` : `${plural(n, 'plant rule')} no longer broken`),
};
/** A smaller share of the figure is noise: it is in the table, not in the text. */
const WORTH_TELLING: Partial<Record<keyof PlanFigures, number>> = { production: 0.003, margin: 0.01, forecastShort: 0.02 };
const ORDER: (keyof PlanFigures)[] = ['conflicts', 'onTime', 'lateTonDays', 'production', 'forecastShort', 'margin', 'changeovers'];

/** The differences between two plans worth telling, the most important first. */
export function effectsOf(before: PlanFigures, after: PlanFigures, others = false): Effect[] {
  const effects = ORDER.flatMap((figure): Effect[] => {
    const change = compareFigure(figureInfo(figure), before, after);
    if (!change || change.verdict === 'same') return [];
    if (Math.abs(change.difference) < Math.abs(before[figure] ?? 0) * (WORTH_TELLING[figure] ?? 0)) return [];
    return [{ figure, text: amount[figure]!(Math.abs(change.difference), change.difference > 0, others), verdict: change.verdict }];
  });
  // how long they wait is only news when no order changes sides
  return effects.some((e) => e.figure === 'onTime') ? effects.filter((e) => e.figure !== 'lateTonDays') : effects;
}

/** "7 fewer orders on time, 478 t less output" */
export const effectText = (effects: Effect[], limit = 3) => effects.slice(0, limit).map((e) => e.text).join(', ');

// ------------------------------------------- the orders a scenario moves, changes or adds

/** A plan with its figures. */
interface Judged {
  result: OptimizeResult;
  figures: PlanFigures;
}

const ownOrders = ({ newOrders, orderChanges }: Scenario) => [
  ...newOrders.map((_, i) => ({ key: `NEW-${i + 1}/1`, name: newOrders.length > 1 ? `New order ${i + 1}` : 'The new order' })),
  ...orderChanges.map((change) => ({ key: orderKey(change), name: `Order ${orderKey(change)}` })),
];

/** The figures of a plan as if the orders of the scenario did not count. */
function withoutOwn(scenario: Scenario, { result, figures }: Judged): PlanFigures {
  const keys = new Set(ownOrders(scenario).map(({ key }) => key));
  if (!keys.size) return figures;
  const own = (order: PlannedOrder) => keys.has(orderKey(order));
  const onTime = (result.planning?.orders ?? []).filter((order) => own(order) && order.in_horizon && order.status === 'on_time').length;
  return { ...figures, onTime: figures.onTime - onTime, lateTonDays: figures.lateTonDays - overdueByDay(result, own).reduce((sum, tons) => sum + tons, 0) };
}

/** What a scenario does to a plan: `own` for each order it is about, `rest` for everything else. */
export function scenarioEffects(scenario: Scenario, before: Judged, after: Judged): { own: Effect[]; rest: Effect[] } {
  const orders = ownOrders(scenario);
  const own = orders.flatMap(({ key, name }): Effect[] => {
    const order = after.result.planning?.orders.find((o) => orderKey(o) === key);
    if (!order || order.status === 'after_horizon') return [];                      // cancelled, or due after the plan
    if (order.status === 'on_time') return [{ figure: 'onTime', text: `${name} can load on time`, verdict: 'better' }];
    const when = order.ready_date ? `is ready on ${formatShortDay(order.ready_date)}, ${plural(order.late_days ?? 0, 'day')} late` : 'is not covered';
    return [{ figure: 'onTime', text: `${name} ${when}`, verdict: 'worse' }];
  });
  return { own, rest: effectsOf(withoutOwn(scenario, before), withoutOwn(scenario, after), orders.length > 0) };
}

/** The same in sentences. `nothing` is said of the rest of the plan when it stays as good as it was. */
export function tellScenario(scenario: Scenario, before: Judged, after: Judged, { nothing, limit }: { nothing?: string; limit?: number } = {}) {
  const { own, rest } = scenarioEffects(scenario, before, after);
  const same = nothing ?? `as many ${ownOrders(scenario).length ? 'of the other ' : ''}orders are on time as before`;
  const afterPlan = ownOrders(scenario).filter(({ key }) => after.result.planning?.orders.some((o) => orderKey(o) === key && o.status === 'after_horizon'));
  return {
    text: `${[effectText(rest, limit) || same, ...own.map((effect) => effect.text), ...afterPlan.map(({ name }) => `${name} loads after the plan ends`)].join('. ')}.`,
    worse: [...own, ...rest].some((effect) => effect.verdict === 'worse'),
  };
}
