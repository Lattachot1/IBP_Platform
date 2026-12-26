'use client';

import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

import { ChartTooltip } from '@/components/charts/ChartTooltip';
import { Legend } from '@/components/charts/Legend';
import { AXIS, GRID, PRIMARY, TICK } from '@/components/charts/theme';
import { GroupName } from '@/components/ui/GroupName';
import { Slider } from '@/components/ui/Slider';
import { dispOf } from '@/features/optimize/grades';
import type { ForecastCell } from '@/features/coverage/api';
import { formatMonth, formatPrice, formatRounded, formatUsd, signedPct, signedUsd } from '@/lib/format';

import type { Economics } from '../api';
import { salesByGroup, salesByMonth, total, type MonthSales } from '../outlook';
import { useEconomics } from '../useEconomics';
import { PriceProblem } from './PriceProblem';

const COST = '#94a3b8';

/** Expected revenue and margin over butadiene, with the butadiene price and the demand to try out. */
export function MarginOutlook({ cells, base }: { cells: ForecastCell[]; base: Economics }) {
  const [butadienePct, setButadienePct] = useState(0);
  const [demandPct, setDemandPct] = useState(0);
  const { data: moved, error, reload } = useEconomics(butadienePct);
  const which = moved?.cases.changed ? 'changed' : 'base';
  const now = moved ? salesByMonth(cells, moved, which, demandPct) : [];
  const expected = salesByMonth(cells, base, 'base');
  const changed = butadienePct !== 0 || demandPct !== 0;
  const [sum, before] = [total(now), total(expected)];
  const cases = { low: total(salesByMonth(cells, base, 'low')), high: total(salesByMonth(cells, base, 'high')) };
  const groups = salesByGroup(now).sort((a, b) => b.margin / b.tons - a.margin / a.tons);
  const widest = Math.max(1, ...groups.map((g) => g.margin / g.tons));
  if (error && !moved) return <PriceProblem error={error} onRetry={reload} />;
  if (!expected.length) return <p className="card px-5 py-4 text-sm text-slate-600">There is no demand forecast for the months with a price forecast.</p>;
  const months = `${formatMonth(expected[0].month)} to ${formatMonth(expected[expected.length - 1].month)}`;

  return (
    <div className="space-y-4">
      <section className="card grid gap-x-10 gap-y-4 px-5 py-4 md:grid-cols-[1fr_1fr_auto] md:items-end" aria-label="Assumptions">
        <Slider label="Butadiene, against the expected price" min={-40} max={80} step={5} value={butadienePct} onChange={setButadienePct} format={signedPct} />
        <Slider label="Demand, against the forecast" min={-30} max={30} step={5} value={demandPct} onChange={setDemandPct} format={signedPct} />
        <button type="button" className="btn btn-sm" disabled={!changed} onClick={() => { setButadienePct(0); setDemandPct(0); }}>Reset</button>
      </section>

      <div className="grid gap-4 xl:grid-cols-2 xl:items-start">
        <section className="card px-5 py-4" aria-label="Sales per month">
          <h2 className="panel-title">Expected sales, {months}</h2>
          <p className="panel-note">
            {formatUsd(sum.revenue)} of revenue, of which {formatUsd(sum.margin)} stay after butadiene
            {changed && <> ({signedUsd(sum.margin - before.margin)} against the forecast)</>}.
          </p>
          <div className="mt-3"><Legend entries={[{ label: 'Margin over butadiene', color: PRIMARY, mark: 'box' }, { label: 'Butadiene in it', color: COST, mark: 'box' }]} /></div>
          <SalesChart months={now} />
          <p className="mt-2 text-xs leading-5 text-slate-600">
            Along the low and the high butadiene path the margin is {formatUsd(cases.low.margin)} and {formatUsd(cases.high.margin)}. Selling prices follow butadiene a month or two later, so a rising
            price costs margin first. Other costs are not in the client files.
          </p>
        </section>

        <section className="card overflow-hidden" aria-label="Margin per product group">
          <div className="px-5 pb-3 pt-4">
            <h2 className="panel-title">What a ton of each product leaves</h2>
            <p className="panel-note">Selling price less butadiene, average of {months}.</p>
          </div>
          <table className="data-table">
            <thead><tr><th>Product</th><th className="num">Tons</th><th className="num">Price</th><th className="w-[38%]">Margin per ton</th><th className="num">Margin</th></tr></thead>
            <tbody>
              {groups.map((g) => (
                <tr key={g.group}>
                  <td className="whitespace-nowrap"><GroupName group={g.group}>{dispOf(g.group)}{base.held_prices[g.group] && ' *'}</GroupName></td>
                  <td className="num">{formatRounded(g.tons)}</td>
                  <td className="num">{formatPrice(g.revenue / g.tons)}</td>
                  <td>
                    <span className="flex items-center gap-2.5">
                      <span className="h-2 flex-1" aria-hidden="true"><span className="block h-2 rounded-r-full bg-ube-600" style={{ width: `${Math.max(0, (g.margin / g.tons / widest) * 100)}%` }} /></span>
                      <span className="w-12 text-right font-medium tabular-nums text-slate-900">{formatPrice(g.margin / g.tons)}</span>
                    </span>
                  </td>
                  <td className="num">{formatUsd(g.margin)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {groups.some((g) => base.held_prices[g.group]) && <p className="border-t border-slate-100 px-5 py-2.5 text-xs text-slate-600">* No price forecast: the last known price is used.</p>}
        </section>
      </div>
    </div>
  );
}

function SalesChart({ months }: { months: MonthSales[] }) {
  return (
    <div className="mt-3 h-64">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={months} margin={{ top: 20, right: 8, bottom: 0, left: 0 }} barCategoryGap="38%">
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="month" tick={TICK} tickLine={false} axisLine={{ stroke: AXIS }} tickFormatter={formatMonth} />
          <YAxis tick={TICK} tickLine={false} axisLine={false} tickFormatter={formatUsd} width={58} />
          <Tooltip
            cursor={{ fill: '#f1f5f9' }}
            content={({ active, payload }) => {
              if (!active || !payload?.[0]) return null;
              const m = payload[0].payload as MonthSales;
              return (
                <ChartTooltip
                  title={formatMonth(m.month)}
                  lines={[
                    { label: 'Sales', value: `${formatRounded(m.tons)} t` },
                    { label: 'Revenue', value: formatUsd(m.revenue) },
                    { label: 'Butadiene in it', value: formatUsd(m.butadiene), color: COST },
                    { label: 'Margin over butadiene', value: formatUsd(m.margin), color: PRIMARY },
                  ]}
                />
              );
            }}
          />
          <Bar dataKey="margin" stackId="usd" fill={PRIMARY} isAnimationActive={false}>
            <LabelList dataKey="margin" position="center" fill="#ffffff" fontSize={12} fontWeight={600} formatter={(value: unknown) => formatUsd(Number(value))} />
          </Bar>
          <Bar dataKey="butadiene" stackId="usd" fill={COST} stroke="#ffffff" strokeWidth={1} radius={[4, 4, 0, 0]} isAnimationActive={false}>
            <LabelList dataKey="revenue" position="top" fill="#334155" fontSize={12} formatter={(value: unknown) => formatUsd(Number(value))} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
