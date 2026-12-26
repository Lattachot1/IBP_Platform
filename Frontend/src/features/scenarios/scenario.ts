// A scenario: what is different from the current plan. The planner takes the same changes in two ways: the current
// schedule kept as it is, and a new plan that knows about them. Pure functions.

import type { Pair } from '@/features/optimize/manualPlan';
import type { NewOrder, OptimizeResult, OrderChange, PlanChanges, PlantStop } from '@/features/optimize/types';
import { groupsOfMaterials, orderKey, type EconomicsCaseId } from '@/features/plans/figures';
import { addDays } from '@/lib/dates';
import { formatRounded, formatShortDay, plural, signedPct } from '@/lib/format';

import { deliveriesOf, type LateCargo, type Supply } from './supply';

export interface Scenario {
  /** demand against the forecast, in % */
  demandPct: number;
  /** product group -> %, on top of demandPct */
  groupPct: Record<string, number>;
  orderChanges: OrderChange[];
  newOrders: NewOrder[];
  /** the plant, or one reactor pair, stands still */
  stop: { start: string; days: number; pair: Pair | null } | null;
  /** a butadiene cargo that comes late; null = there is always enough */
  cargo: LateCargo | null;
  /** days in quality control; null = as planned */
  qcDays: number | null;
  /** ships to customers take longer; country null = everywhere */
  voyage: { days: number; country: string | null } | null;
  /** butadiene price path the money figures follow; 'changed' = the expected one moved by pricePct */
  price: EconomicsCaseId;
  pricePct: number;
  /** what a new plan looks for (OBJECTIVES); null = the same as the current plan */
  objective: string | null;
}

export const AS_PLANNED: Scenario = {
  demandPct: 0, groupPct: {}, orderChanges: [], newOrders: [], stop: null, cargo: null, qcDays: null, voyage: null,
  price: 'base', pricePct: 0, objective: null,
};

/** The changes for the planner; null when the scenario leaves the plant, the orders and the demand alone. */
export function changesOf(scenario: Scenario, supply: Supply | null, { warned = false } = {}): PlanChanges | null {
  const changes: PlanChanges = {};
  const demand = [
    { pct: scenario.demandPct, group: null },
    ...Object.entries(scenario.groupPct).map(([group, pct]) => ({ pct, group })),
  ].filter((change) => change.pct !== 0);
  if (demand.length) changes.demand = demand;
  if (scenario.orderChanges.length) changes.order_changes = scenario.orderChanges;
  if (scenario.newOrders.length) changes.new_orders = scenario.newOrders;
  if (scenario.stop && scenario.stop.days > 0) changes.plant_stops = [scenario.stop];
  if (scenario.qcDays !== null) changes.qc_days = scenario.qcDays;
  // a plan that is kept runs until the tanks are empty; a new one saves butadiene where it hurts least
  if (scenario.cargo && scenario.cargo.days > 0 && supply) {
    changes.butadiene = { ...deliveriesOf(supply, scenario.cargo), ...(warned ? {} : { run_until_empty: true }) };
  }
  return Object.keys(changes).length ? changes : null;
}

/** The changes a saved plan already assumes, with those of a scenario on top. */
export function mergeChanges(assumed: PlanChanges | null | undefined, changes: PlanChanges | null): PlanChanges | null {
  if (!assumed || !changes) return changes ?? assumed ?? null;
  const moved = new Set((changes.order_changes ?? []).map(orderKey));
  return {
    plant_stops: [...(assumed.plant_stops ?? []), ...(changes.plant_stops ?? [])],
    order_changes: [...(assumed.order_changes ?? []).filter((o) => !moved.has(orderKey(o))), ...(changes.order_changes ?? [])],
    new_orders: [...(assumed.new_orders ?? []), ...(changes.new_orders ?? [])],
    demand: [...(assumed.demand ?? []), ...(changes.demand ?? [])],
    qc_days: changes.qc_days ?? assumed.qc_days ?? null,
    butadiene: changes.butadiene ?? assumed.butadiene ?? null,
  };
}

/** Does it change what the plant makes or has to deliver? Prices and voyages do not. */
export const changesPlan = (scenario: Scenario) =>
  scenario.demandPct !== 0 || Object.values(scenario.groupPct).some((pct) => pct !== 0) || scenario.orderChanges.length > 0
  || scenario.newOrders.length > 0 || (scenario.stop?.days ?? 0) > 0 || (scenario.cargo?.days ?? 0) > 0 || scenario.qcDays !== null;

const changesPrice = (scenario: Scenario) => scenario.price !== 'base' && (scenario.price !== 'changed' || scenario.pricePct !== 0);

/** Is anything different from the current plan? What a new plan should look for is not a change yet. */
export const isActive = (scenario: Scenario) => changesPlan(scenario) || changesPrice(scenario) || (scenario.voyage?.days ?? 0) > 0;

/** The case of the economics the money figures are read from. */
export const moneyCase = (scenario: Scenario): EconomicsCaseId => (changesPrice(scenario) ? scenario.price : 'base');

// -------------------------------------------------------------- in words

/** What the texts need to know about the plan. */
export interface ScenarioWords {
  result: OptimizeResult;
  supply: Supply | null;
  /** plant group -> name on screen */
  groupName: (group: string) => string;
  /** material number -> product name */
  productName: (material: string) => string;
  countryName?: (code: string) => string;
}

const percent = (pct: number) => `${Math.abs(pct)}% ${pct > 0 ? 'more' : 'less'}`;

const demandText = (pct: number, group: string | null | undefined, words: Pick<ScenarioWords, 'groupName'>) =>
  `${percent(pct)} demand${group ? ` for ${words.groupName(group)}` : ''}`;
const stopText = (stop: PlantStop) => `${stop.pair ?? 'The plant'} stops for ${plural(stop.days, 'day')} from ${formatShortDay(stop.start)}`;
const qcText = (days: number) => `Quality control takes ${plural(days, 'day')}`;
const newOrderText = (order: NewOrder, words: Pick<ScenarioWords, 'productName'>) =>
  `New order: ${formatRounded(order.tons)} t of ${words.productName(order.material_no)} for ${formatShortDay(order.due_date)}`;

function orderText(change: OrderChange, result: OptimizeResult): string {
  const order = result.planning?.orders.find((o) => orderKey(o) === orderKey(change));
  const name = `Order ${orderKey(change)}`;
  if (change.tons === 0) return `${name} is cancelled`;
  const parts = [];
  // a plan made for the change knows only the new date and tons
  const was = { due: order && order.due_date !== change.due_date ? ` instead of ${formatShortDay(order.due_date)}` : '', tons: order && order.open_tons !== change.tons ? ` instead of ${formatRounded(order.open_tons)} t` : '' };
  if (change.due_date) parts.push(`loads on ${formatShortDay(change.due_date)}${was.due}`);
  if (change.tons) parts.push(`is ${formatRounded(change.tons)} t${was.tons}`);
  return `${name} ${parts.join(' and ')}`;
}

/** Every change as a short text. */
export function describe(scenario: Scenario, words: ScenarioWords): string[] {
  const { stop, cargo, qcDays, voyage } = scenario;
  const out: string[] = [];
  if (scenario.demandPct) out.push(demandText(scenario.demandPct, null, words));
  for (const [group, pct] of Object.entries(scenario.groupPct)) if (pct) out.push(demandText(pct, group, words));
  if (cargo && cargo.days > 0) {
    const due = words.supply?.cargoes.find((c) => c.number === cargo.number);
    out.push(`Butadiene cargo${due ? ` of ${formatShortDay(due.date)}` : ''} ${plural(cargo.days, 'day')} late`);
  }
  if (changesPrice(scenario)) {
    out.push(scenario.price === 'changed' ? `Butadiene price ${signedPct(scenario.pricePct)}` : `Butadiene price at the ${scenario.price} end of the forecast`);
  }
  if (stop && stop.days > 0) out.push(stopText(stop));
  if (qcDays !== null) out.push(qcText(qcDays));
  for (const change of scenario.orderChanges) out.push(orderText(change, words.result));
  for (const order of scenario.newOrders) out.push(newOrderText(order, words));
  if (voyage && voyage.days > 0) out.push(`Ships${voyage.country ? ` to ${words.countryName?.(voyage.country) ?? voyage.country}` : ''} take ${plural(voyage.days, 'more day')}`);
  return out;
}

/** What a saved plan assumes on top of the planning data, one short text each. */
export function describeChanges(changes: PlanChanges, words: Pick<ScenarioWords, 'result' | 'groupName' | 'productName'>): string[] {
  const { butadiene } = changes;
  return [
    ...(changes.demand ?? []).map((change) => demandText(change.pct, change.group, words)),
    ...(butadiene ? [`Butadiene: ${formatRounded(butadiene.stock_tons)} t in the tanks, cargoes on ${butadiene.deliveries.map((d) => formatShortDay(d.date)).join(', ')}`] : []),
    ...(changes.plant_stops ?? []).map(stopText),
    ...(typeof changes.qc_days === 'number' ? [qcText(changes.qc_days)] : []),
    ...(changes.order_changes ?? []).map((change) => orderText(change, words.result)),
    ...(changes.new_orders ?? []).map((order) => newOrderText(order, words)),
  ];
}

// -------------------------------------------------------------- ready-made scenarios

export type PresetId = 'cargo' | 'demand' | 'price' | 'stop' | 'order' | 'qc';

export interface Preset {
  id: PresetId;
  title: string;
  /** what exactly is changed */
  detail: string;
  scenario: Scenario;
}

/** The day an event of a ready-made scenario starts: a few days from today, inside the plan. */
export function eventDay(result: OptimizeResult, today: string, ahead = 3): string {
  const soonest = addDays(today > result.start_date ? today : result.start_date, ahead);
  const latest = addDays(result.start_date, result.horizon_days - 7);
  return soonest <= latest ? soonest : addDays(result.start_date, Math.min(ahead, result.horizon_days - 1));
}

/** Questions worth asking about any plan, filled in with its own dates and products. */
export function presetsFor(result: OptimizeResult, supply: Supply, today: string, productName: (material: string) => string): Preset[] {
  const planning = result.planning;
  const day = eventDay(result, today);
  const presets: Preset[] = [];
  const add = (id: PresetId, title: string, detail: string, changes: Partial<Scenario>) =>
    presets.push({ id, title, detail, scenario: { ...AS_PLANNED, ...changes } });

  const cargo = supply.cargoes.find((c) => c.date >= today) ?? supply.cargoes[supply.cargoes.length - 1];
  if (cargo) add('cargo', 'Butadiene late', `The cargo of ${formatShortDay(cargo.date)} comes 7 days late`, { cargo: { number: cargo.number, days: 7 } });
  add('stop', 'Plant stop', `Nothing runs for 5 days from ${formatShortDay(day)}`, { stop: { start: day, days: 5, pair: null } });
  add('demand', 'More demand', '15% above the forecast, all products', { demandPct: 15 });
  add('price', 'High price', 'Butadiene follows the high end of its forecast', { price: 'high' });
  if (planning) {
    const tons = new Map<string, number>();
    for (const order of planning.orders) if (order.in_horizon) tons.set(order.material_no, (tons.get(order.material_no) ?? 0) + order.open_tons);
    const [most] = Array.from(tons).sort((a, b) => b[1] - a[1]);
    if (most) {
      const due = addDays(day, 7);
      add('order', 'Rush order', `100 t more of ${productName(most[0])}, loading ${formatShortDay(due)}`, { newOrders: [{ material_no: most[0], tons: 100, due_date: due }] });
    }
    add('qc', 'Slow QC', `Release takes ${planning.qc_days + 2} days, not ${planning.qc_days}`, { qcDays: planning.qc_days + 2 });
  }
  return presets;
}

/** Two scenarios with the same key are the same one. */
export const scenarioKey = (scenario: Scenario) => JSON.stringify(scenario);

/** The same changes: what a new plan should look for is a choice of its own. */
export const sameScenario = (a: Scenario, b: Scenario) => scenarioKey({ ...a, objective: null }) === scenarioKey({ ...b, objective: null });

/** The groups a plan makes, in the plan's own order. */
export function groupsOf(result: OptimizeResult): string[] {
  const used = new Set(Object.values(groupsOfMaterials(result)));
  return result.grades.map((g) => g.id).filter((id) => used.has(id));
}
