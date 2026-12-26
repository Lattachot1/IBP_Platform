// Where the rubber of a plan comes from and what it is for, and how to draw that as a flow. Pure functions.

import type { OptimizeResult } from '@/features/optimize/types';
import { groupsOfMaterials } from '@/features/plans/figures';

export const SOURCES = [
  { id: 'stock', label: 'Stock' },
  { id: 'qc', label: 'In quality control' },
  { id: 'production', label: 'Production' },
] as const;
export const TARGETS = [
  { id: 'onTime', label: 'Orders on time' },
  { id: 'late', label: 'Late orders' },
  { id: 'expected', label: 'Expected orders' },
  { id: 'after', label: 'Left after the plan' },
] as const;
export type SourceId = (typeof SOURCES)[number]['id'];
export type TargetId = (typeof TARGETS)[number]['id'];

export interface GroupTons {
  group: string;
  from: Record<SourceId, number>;
  to: Record<TargetId, number>;
  tons: number;
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

/** For each group: stock, lots in quality control and output; and the orders and the demand they serve. */
export function tonsByGroup(result: OptimizeResult): GroupTons[] {
  const { planning } = result;
  if (!planning) return [];
  const groupOf = groupsOfMaterials(result);
  return result.grades.flatMap(({ id: group }): GroupTons[] => {
    const products = planning.products.filter((p) => p.group === group);
    const from = {
      stock: sum(products.map((p) => p.start_stock)),
      qc: sum(products.map((p) => sum(p.qc_release))),
      production: sum(products.map((p) => sum(p.produced))),
    };
    // an order that is not covered gets nothing out of this plan
    const served = planning.orders.filter((o) => o.in_horizon && o.ready_date && groupOf[o.material_no] === group);
    const used = {
      onTime: sum(served.filter((o) => o.status === 'on_time').map((o) => o.open_tons)),
      late: sum(served.filter((o) => o.status !== 'on_time').map((o) => o.open_tons)),
      expected: sum(planning.forecast.filter((f) => f.group === group).map((f) => Math.max(0, f.to_produce - f.short_tons))),
    };
    const tons = from.stock + from.qc + from.production;
    if (tons < 0.5) return [];
    return [{ group, from, to: { ...used, after: Math.max(0, tons - used.onTime - used.late - used.expected) }, tons }];
  });
}

export function totalOf(rows: GroupTons[]): Pick<GroupTons, 'from' | 'to' | 'tons'> {
  const add = (pick: (row: GroupTons) => number) => sum(rows.map(pick));
  return {
    from: { stock: add((r) => r.from.stock), qc: add((r) => r.from.qc), production: add((r) => r.from.production) },
    to: { onTime: add((r) => r.to.onTime), late: add((r) => r.to.late), expected: add((r) => r.to.expected), after: add((r) => r.to.after) },
    tons: add((r) => r.tons),
  };
}

// ------------------------------------------------------------- the drawing

export interface Box {
  id: string;
  y: number;
  height: number;
  tons: number;
}

/** A band from a box on the left to one on the right. */
export interface Band {
  id: string;
  group: string;
  from: string;
  to: string;
  tons: number;
  /** top edges */
  y0: number;
  y1: number;
  height: number;
}

export interface Flow {
  /** sources, groups, targets */
  columns: [Box[], Box[], Box[]];
  bands: Band[];
}

/** Heights to one scale in all three columns; each column fills the full height, and no two boxes come closer than `gap`. */
export function flowOf(rows: GroupTons[], height: number, gap: number): Flow {
  const all = totalOf(rows);
  if (all.tons <= 0) return { columns: [[], [], []], bands: [] };
  const lists = [
    SOURCES.map(({ id }) => ({ id: id as string, tons: all.from[id] })),
    rows.map((row) => ({ id: row.group, tons: row.tons })),
    TARGETS.map(({ id }) => ({ id: id as string, tons: all.to[id] })),
  ].map((list) => list.filter((box) => box.tons >= 0.5));
  // orders served on top of the tons there are (a rounding) may make the right side the taller one
  const most = Math.max(...lists.map((list) => sum(list.map((box) => box.tons))));
  const scale = (height - gap * (Math.max(...lists.map((list) => list.length)) - 1)) / most;
  const columns = lists.map((list) => {
    const space = list.length > 1 ? (height - sum(list.map((box) => box.tons)) * scale) / (list.length - 1) : 0;
    let y = list.length > 1 ? 0 : (height - list[0].tons * scale) / 2;
    return list.map(({ id, tons }): Box => {
      const box = { id, y, height: tons * scale, tons };
      y += box.height + space;
      return box;
    });
  }) as Flow['columns'];

  // bands leave and enter each box in the order of the boxes they lead to
  const [left, right] = [new Map<string, number>(), new Map<string, number>()];
  const place = (used: Map<string, number>, box: Box, tons: number) => {
    const y = box.y + (used.get(box.id) ?? 0);
    used.set(box.id, y - box.y + tons * scale);
    return y;
  };
  const bands: Band[] = [];
  const connect = (group: string, from: Box | undefined, to: Box | undefined, tons: number) => {
    if (!from || !to || tons < 0.5) return;
    bands.push({ id: `${from.id}-${to.id}`, group, from: from.id, to: to.id, tons, y0: place(right, from, tons), y1: place(left, to, tons), height: tons * scale });
  };
  const find = (column: number, id: string) => columns[column].find((box) => box.id === id);
  for (const { id } of SOURCES) for (const row of rows) connect(row.group, find(0, id), find(1, row.group), row.from[id]);
  for (const row of rows) for (const { id } of TARGETS) connect(row.group, find(1, row.group), find(2, id), row.to[id]);
  return { columns, bands };
}
