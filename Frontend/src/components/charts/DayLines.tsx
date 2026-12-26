'use client';

import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

import { formatRounded, formatShortDay } from '@/lib/format';

import { ChartTooltip } from './ChartTooltip';
import { Legend } from './Legend';
import { AXIS, GRID, TICK } from './theme';

export interface DaySeries {
  key: string;
  label: string;
  color: string;
  /** what the others are compared with: a filled area behind them */
  reference?: boolean;
}
export type DayRow = { iso: string } & Record<string, number | string | null>;

/** Tons per day of a plan, one line per version. */
export function DayLines({ rows, series, height = 220, marks = [] }: {
  rows: DayRow[];
  series: DaySeries[];
  height?: number;
  /** days worth a vertical line */
  marks?: { iso: string; label: string; color: string }[];
}) {
  return (
    <div>
      {series.length > 1 && <Legend entries={series} />}
      <div className="mt-3" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: marks.length ? 18 : 8, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke={GRID} />
            <XAxis dataKey="iso" minTickGap={40} tick={TICK} tickLine={false} axisLine={{ stroke: AXIS }} tickFormatter={formatShortDay} />
            <YAxis tick={TICK} tickLine={false} axisLine={false} tickFormatter={formatRounded} width={52} />
            {marks.map((mark) => (
              <ReferenceLine key={mark.iso + mark.label} x={mark.iso} stroke={mark.color} strokeDasharray="3 3" label={{ value: mark.label, position: 'top', fontSize: 11, fill: '#334155' }} />
            ))}
            <Tooltip
              content={({ active, payload }) => {
                const row = active ? (payload?.[0]?.payload as DayRow | undefined) : undefined;
                if (!row) return null;
                return (
                  <ChartTooltip
                    title={formatShortDay(row.iso)}
                    lines={series.filter((s) => typeof row[s.key] === 'number').map((s) => ({ label: s.label, value: `${formatRounded(row[s.key] as number)} t`, color: s.color }))}
                  />
                );
              }}
            />
            {series.map((s) => (s.reference
              ? <Area key={s.key} type="linear" dataKey={s.key} stroke={s.color} strokeWidth={2} fill={s.color} fillOpacity={0.14} dot={false} isAnimationActive={false} />
              : <Line key={s.key} type="linear" dataKey={s.key} stroke={s.color} strokeWidth={2} dot={false} isAnimationActive={false} />))}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
