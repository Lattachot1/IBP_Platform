// The orders of a plan by loading week and by product, on time and late. Pure functions.

import type { OptimizeResult } from '@/features/optimize/types';
import { groupsOfMaterials, isLate } from '@/features/plans/figures';
import { mondayOf } from '@/lib/dates';

export interface Due {
  /** the Monday of the week, or the product group */
  id: string;
  /** tons */
  onTime: number;
  late: number;
  orders: number;
  lateOrders: number;
}

function collect(result: OptimizeResult, idOf: (order: { due_date: string; material_no: string }) => string): Due[] {
  const found = new Map<string, Due>();
  (result.planning?.orders ?? []).filter((o) => o.in_horizon).forEach((order) => {
    const id = idOf(order);
    const due = found.get(id) ?? { id, onTime: 0, late: 0, orders: 0, lateOrders: 0 };
    const late = isLate(order);
    due[late ? 'late' : 'onTime'] += order.open_tons;
    due.orders += 1;
    due.lateOrders += late ? 1 : 0;
    found.set(id, due);
  });
  return Array.from(found.values());
}

/** One entry for each week of the plan in which something loads, in order. */
export const dueByWeek = (result: OptimizeResult) => collect(result, (o) => mondayOf(o.due_date)).sort((a, b) => a.id.localeCompare(b.id));

/** One entry for each product group, the most late tons first. */
export function dueByGroup(result: OptimizeResult): Due[] {
  const groups = groupsOfMaterials(result);
  return collect(result, (o) => groups[o.material_no] ?? '').sort((a, b) => b.late - a.late || b.onTime - a.onTime);
}
