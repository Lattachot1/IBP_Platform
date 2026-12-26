import { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

import { ChartTooltip } from '@/components/charts/ChartTooltip';
import { Legend } from '@/components/charts/Legend';
import { AXIS, GRID, PUNCTUALITY, TICK } from '@/components/charts/theme';
import { GroupName } from '@/components/ui/GroupName';
import type { OptimizeResult } from '@/features/optimize/types';
import { formatRounded, formatShortDay, plural } from '@/lib/format';

import { dueByGroup, dueByWeek, type Due } from '../due';

const tons = (n: number) => `${formatRounded(n)} t`;
const lines = (due: Due) => [
  { label: 'Late', value: `${tons(due.late)}, ${plural(due.lateOrders, 'order')}`, color: PUNCTUALITY.late },
  { label: 'On time', value: `${tons(due.onTime)}, ${plural(due.orders - due.lateOrders, 'order')}`, color: PUNCTUALITY.onTime },
];

/** Where the late orders are: in which weeks, and for which products. */
export function OrdersDue({ result, nameOf }: { result: OptimizeResult; nameOf: (group: string) => string }) {
  const weeks = useMemo(() => dueByWeek(result), [result]);
  const groups = useMemo(() => dueByGroup(result), [result]);
  if (!weeks.length) return null;
  const most = Math.max(1, ...groups.map((g) => g.onTime + g.late));
  return (
    <section className="card px-5 py-4" aria-label="Orders on time and late">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h2 className="panel-title">Which orders are late</h2>
        <Legend entries={[{ label: 'On time', color: PUNCTUALITY.onTime, mark: 'box' }, { label: 'Late or not covered', color: PUNCTUALITY.late, mark: 'box' }]} />
      </div>
      <div className="grid gap-x-10 gap-y-6 lg:grid-cols-2">
        <div>
          <h3 className="mb-2 text-[13px] text-slate-600">By the week they load, in tons</h3>
          <div style={{ height: 232 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weeks} margin={{ top: 4, right: 4, bottom: 0, left: 0 }} barCategoryGap="28%">
                <CartesianGrid vertical={false} stroke={GRID} />
                <XAxis dataKey="id" tick={TICK} tickLine={false} axisLine={{ stroke: AXIS }} tickFormatter={formatShortDay} minTickGap={12} />
                <YAxis tick={TICK} tickLine={false} axisLine={false} tickFormatter={formatRounded} width={48} />
                <Tooltip
                  cursor={{ fill: '#f1f5f9' }}
                  content={({ active, payload }) => {
                    const due = active ? (payload?.[0]?.payload as Due | undefined) : undefined;
                    return due ? <ChartTooltip title={`Week from ${formatShortDay(due.id)}`} lines={lines(due)} /> : null;
                  }}
                />
                <Bar dataKey="onTime" stackId="due" fill={PUNCTUALITY.onTime} stroke="#fff" strokeWidth={1} isAnimationActive={false} />
                <Bar dataKey="late" stackId="due" fill={PUNCTUALITY.late} stroke="#fff" strokeWidth={1} radius={[4, 4, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div>
          <h3 className="mb-2 text-[13px] text-slate-600">By product</h3>
          <ul className="divide-y divide-slate-100">
            {groups.map((due) => (
              <li key={due.id} className="grid grid-cols-[92px_minmax(0,1fr)_112px] items-center gap-3 py-[7px] text-[13px]" title={lines(due).map((l) => `${l.label}: ${l.value}`).join('\n')}>
                <span className="text-slate-900"><GroupName group={due.id}>{nameOf(due.id)}</GroupName></span>
                <span className="flex h-2.5 gap-0.5" aria-hidden="true">
                  {due.onTime > 0 && <i className="rounded-sm" style={{ width: `${(due.onTime / most) * 100}%`, background: PUNCTUALITY.onTime }} />}
                  {due.late > 0 && <i className="rounded-sm" style={{ width: `${(due.late / most) * 100}%`, background: PUNCTUALITY.late }} />}
                </span>
                <span className="text-right tabular-nums text-slate-600">
                  {due.lateOrders ? <><span className="font-semibold text-slate-900">{due.lateOrders} late</span> of {due.orders}</> : `all ${due.orders} on time`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
