'use client';

import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

import { formatMonth } from '@/lib/format';

import { ChartTooltip, type TooltipLine } from './ChartTooltip';
import type { ForecastRow } from './forecastRows';
import { Legend, type LegendEntry } from './Legend';
import { AXIS, GRID, NEUTRAL, TICK } from './theme';

/** Known months as a solid line, the forecast dashed with its range. */
export function ForecastChart({ rows, color, names, format, height = 300 }: {
  rows: ForecastRow[];
  color: string;
  names: { actual: string; forecast: string; band: string; second?: string };
  format: (value: number) => string;
  height?: number;
}) {
  const legend: LegendEntry[] = [
    { label: names.actual, color },
    { label: names.forecast, color, mark: 'dashed' },
    { label: names.band, color, mark: 'band' },
    ...(names.second ? [{ label: names.second, color: NEUTRAL } as LegendEntry] : []),
  ];

  function tooltip(row: ForecastRow) {
    const lines: TooltipLine[] = [];
    if (row.actual !== null) lines.push({ label: names.actual, value: format(row.actual), color });
    else if (row.forecast !== null) {
      lines.push({ label: names.forecast, value: format(row.forecast), color, dashed: true });
      if (row.band) lines.push({ label: names.band, value: `${format(row.band[0])} to ${format(row.band[1])}` });
    }
    const second = row.second ?? row.secondForecast ?? null;
    if (names.second && second !== null) lines.push({ label: names.second, value: format(second), color: NEUTRAL, dashed: row.second === null });
    return <ChartTooltip title={formatMonth(row.period)} lines={lines} />;
  }

  return (
    <div>
      <Legend entries={legend} />
      <div className="mt-3" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke={GRID} />
            <XAxis dataKey="period" minTickGap={44} tick={TICK} tickLine={false} axisLine={{ stroke: AXIS }} tickFormatter={formatMonth} />
            <YAxis tick={TICK} tickLine={false} axisLine={false} tickFormatter={format} width={58} />
            <Tooltip content={({ active, payload }) => (active && payload?.[0] ? tooltip(payload[0].payload as ForecastRow) : null)} />
            <Area type="linear" dataKey="band" stroke="none" fill={color} fillOpacity={0.14} isAnimationActive={false} activeDot={false} />
            {names.second && (
              <>
                <Line type="linear" dataKey="second" stroke={NEUTRAL} strokeWidth={2} dot={false} isAnimationActive={false} />
                <Line type="linear" dataKey="secondForecast" stroke={NEUTRAL} strokeWidth={2} strokeDasharray="6 4" dot={false} isAnimationActive={false} />
              </>
            )}
            <Line type="linear" dataKey="actual" stroke={color} strokeWidth={2} dot={false} isAnimationActive={false} />
            <Line type="linear" dataKey="forecast" stroke={color} strokeWidth={2} strokeDasharray="6 4" dot={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
