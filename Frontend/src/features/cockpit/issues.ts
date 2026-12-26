// What somebody has to decide about a plan, worked out from its figures. Pure functions.

import type { OptimizeResult, PlannedOrder } from '@/features/optimize/types';
import { groupsOfMaterials, isLate, marginOf, orderValue } from '@/features/plans/figures';
import type { Economics } from '@/features/prices/api';
import { addDays, monthsBetween, monthOf } from '@/lib/dates';
import { formatDay, formatMonth, formatRounded, formatShortDay, formatUsd, plural } from '@/lib/format';
import { STALE_STOCK_DAYS } from '@/lib/stockAge';

export type Owner = 'Commercial' | 'Production' | 'Procurement' | 'Planning';

export interface Issue {
  /** the same for the same matter, so notes about it are found again */
  id: string;
  owner: Owner;
  /** what is the matter, with the figure */
  title: string;
  detail: string;
  /** what has to be decided */
  decision: string;
  href: string;
  link: string;
}

/** Tons made beyond everything known: less is a rounding of whole campaign days. */
const SURPLUS_TONS = 100;
const FORECAST_TONS = 50;
/** Product groups with late orders that get a line of their own. */
const LATE_GROUPS = 3;
const OLD_PRICE_MONTHS = 2;

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const PLAN = { href: '/optimize', link: 'Production plan' };

const lateDays = (order: PlannedOrder) => (order.status === 'not_covered' ? Infinity : order.late_days ?? 0);
const howLate = (orders: PlannedOrder[]) => {
  const worst = Math.max(...orders.map(lateDays));
  return Number.isFinite(worst) ? `up to ${plural(worst, 'day')} late` : 'some of them not covered at all';
};

/** The open questions of a plan, the most urgent first. */
export function issuesOf(result: OptimizeResult, economics: Economics | null, nameOf: (group: string) => string, today: string): Issue[] {
  const planning = result.planning;
  const issues: Issue[] = [];
  if (!planning) return issues;
  const groups = groupsOfMaterials(result);
  const worth = (orders: PlannedOrder[]) => (economics ? sum(orders.map((o) => orderValue(o, groups[o.material_no], economics) ?? 0)) : 0);
  const tons = (orders: PlannedOrder[]) => sum(orders.map((o) => o.open_tons));
  const size = (orders: PlannedOrder[]) => `${formatRounded(tons(orders))} t${economics ? `, worth ${formatUsd(worth(orders))}` : ''}`;

  if (result.conflicts) {
    issues.push({
      id: 'rules', owner: 'Production', ...PLAN, title: `The schedule breaks ${plural(result.conflicts, 'plant rule')}`,
      detail: 'The plant cannot run it like this.', decision: 'Correct the schedule, or make a new plan.',
    });
  }

  // nothing made on the first day leaves quality control before this one
  const reachable = addDays(result.start_date, planning.qc_days);
  const late = planning.orders.filter((o) => o.in_horizon && isLate(o));
  const lost = late.filter((o) => o.due_date < reachable);
  if (lost.length) {
    issues.push({
      id: 'lost', owner: 'Commercial', ...PLAN, title: `${plural(lost.length, 'order')} no plan can make on time`,
      detail: `${size(lost)}. They load before ${formatShortDay(reachable)}, the first day anything new is through quality control.`,
      decision: 'Tell the customers the new loading dates.',
    });
  }

  const byGroup = new Map<string, PlannedOrder[]>();
  for (const order of late) if (order.due_date >= reachable) byGroup.set(groups[order.material_no] ?? '', [...(byGroup.get(groups[order.material_no] ?? '') ?? []), order]);
  Array.from(byGroup).sort((a, b) => worth(b[1]) - worth(a[1]) || tons(b[1]) - tons(a[1])).slice(0, LATE_GROUPS).forEach(([group, orders]) => {
    const made = result.days.find((day) => day.iso >= today && day.parts.some((part) => part.grade === group));
    issues.push({
      id: `late:${group}`, owner: 'Commercial', ...PLAN, title: `${nameOf(group)}: ${plural(orders.length, 'late order')}`,
      detail: `${size(orders)}, ${howLate(orders)}.${made ? ` The plant makes ${nameOf(group)} ${made.iso === today ? 'today' : `again from ${formatShortDay(made.iso)}`}.` : ''}`,
      decision: 'Agree new dates with the customers, or decide which orders come first.',
    });
  });

  const short = new Map<string, { tons: number; months: Set<string> }>();
  for (const row of planning.forecast) {
    const entry = short.get(row.group) ?? { tons: 0, months: new Set<string>() };
    entry.tons += row.short_tons;
    if (row.short_tons > 0.5) entry.months.add(monthOf(row.month));
    short.set(row.group, entry);
  }
  Array.from(short).filter(([, entry]) => entry.tons >= FORECAST_TONS).sort((a, b) => b[1].tons - a[1].tons).forEach(([group, entry]) => {
    issues.push({
      id: `forecast:${group}`, owner: 'Production', ...PLAN, title: `${nameOf(group)}: ${formatRounded(entry.tons)} t of the forecast are not planned`,
      detail: `Expected in ${Array.from(entry.months).sort().map(formatMonth).join(' and ')}, not ordered yet.`,
      decision: `Make more ${nameOf(group)}, or promise less of it.`,
    });
  });

  const surplus = new Map<string, number>();
  for (const p of planning.products) surplus.set(p.group, (surplus.get(p.group) ?? 0) + sum(p.produced) - p.requirement - p.lookahead_tons);
  Array.from(surplus).filter(([, extra]) => extra >= SURPLUS_TONS).sort((a, b) => b[1] - a[1]).forEach(([group, extra]) => {
    const days = result.days.filter((day) => day.parts.some((part) => part.grade === group));
    const daily = sum(days.flatMap((day) => day.parts.filter((part) => part.grade === group).map((part) => part.tons))) / Math.max(1, days.length);
    issues.push({
      id: `surplus:${group}`, owner: 'Production', ...PLAN, title: `${nameOf(group)}: ${formatRounded(extra)} t more than anybody asked for`,
      detail: `Beyond the orders and the forecast, about ${plural(Math.max(1, Math.round(extra / daily)), 'day')} of output. A campaign has a shortest length.`,
      decision: `Check whether a shorter ${nameOf(group)} campaign is possible.`,
    });
  });

  if (economics) {
    const risk = marginOf(result, economics) - marginOf(result, economics, 'high');
    if (risk > 0) {
      issues.push({
        id: 'price', owner: 'Procurement', href: '/prices', link: 'Prices', title: `${formatUsd(risk)} of margin depend on the butadiene price`,
        detail: 'That much is lost when butadiene follows the high end of its forecast. Selling prices follow later.',
        decision: 'Decide how much butadiene to buy at a fixed price.',
      });
    }
    const age = monthsBetween(economics.last_month, monthOf(today));
    if (age > OLD_PRICE_MONTHS) {
      issues.push({
        id: 'price-data', owner: 'Procurement', href: '/prices', link: 'Prices', title: `The last known butadiene price is ${age} months old`,
        detail: `It is from ${formatMonth(economics.last_month)}. Every price after that is a forecast.`, decision: 'Add the prices since then to the client files.',
      });
    }
  }
  if (planning.snapshot_date && addDays(planning.snapshot_date, STALE_STOCK_DAYS) < today) {
    issues.push({
      id: 'stock-data', owner: 'Planning', href: '/planning-data', link: 'Planning data', title: `The stock report is of ${formatDay(planning.snapshot_date)}`,
      detail: 'The plan does not know what was made and shipped since.', decision: 'Import a new stock report and plan again.',
    });
  }
  return issues;
}

/** How the plan stands, in one or two sentences. */
export function headlineOf(result: OptimizeResult, economics: Economics | null, nameOf: (group: string) => string): string {
  const planning = result.planning;
  if (!planning) return 'This plan has no orders behind it.';
  const orders = planning.orders.filter((o) => o.in_horizon);
  const late = orders.filter(isLate);
  if (!orders.length) return 'No order is due in this plan.';
  if (!late.length) return `All ${formatRounded(orders.length)} orders are ready on their loading date.`;
  const groups = groupsOfMaterials(result);
  const count = new Map<string, number>();
  for (const order of late) count.set(groups[order.material_no] ?? '', (count.get(groups[order.material_no] ?? '') ?? 0) + 1);
  const most = Array.from(count).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([group, n]) => `${nameOf(group)} (${n})`).join(' and ');
  const value = economics && sum(late.map((o) => orderValue(o, groups[o.material_no], economics) ?? 0));
  return `${formatRounded(orders.length - late.length)} of ${formatRounded(orders.length)} orders are ready on time. `
    + `The other ${formatRounded(late.length)}${value ? `, worth ${formatUsd(value)},` : ''} come late, most of them ${most}.`;
}
