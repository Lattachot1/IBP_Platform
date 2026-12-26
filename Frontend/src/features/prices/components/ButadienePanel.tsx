'use client';

import { useMemo, useState } from 'react';

import { ForecastChart } from '@/components/charts/ForecastChart';
import { PRIMARY } from '@/components/charts/theme';
import { Details } from '@/components/ui/Details';
import { Segmented } from '@/components/ui/Segmented';
import type { OptimizeResult } from '@/features/optimize/types';
import { monthOf, monthsBetween, todayIso } from '@/lib/dates';
import { formatMonth, formatPrice, formatRounded, formatUsd } from '@/lib/format';
import { useLoad } from '@/lib/useLoad';

import { getButadieneForecast, getButadieneHistory, getButadieneModels, type Economics } from '../api';
import { butadieneNeed, butadieneRows } from '../outlook';
import { PriceProblem } from './PriceProblem';

const RANGES = [{ id: '24', label: '2 years' }, { id: '60', label: '5 years' }, { id: '999', label: 'All' }] as const;
type Range = (typeof RANGES)[number]['id'];

/** The butadiene price: history, forecast with its range, and what the current plan needs. */
export function ButadienePanel({ plan, planName, economics }: { plan: OptimizeResult | null; planName: string | null; economics: Economics | null }) {
  const { data, error, reload } = useLoad(() => Promise.all([getButadieneForecast(6), getButadieneHistory(), getButadieneModels()]));
  const [range, setRange] = useState<Range>('24');
  const rows = useMemo(() => (data ? butadieneRows(data[1].months, data[0], Number(range)) : []), [data, range]);
  if (error) return <PriceProblem error={error} onRetry={reload}>No butadiene prices</PriceProblem>;
  if (!data) return <p className="card px-5 py-4 text-sm text-slate-600">Loading the butadiene prices</p>;

  const [forecast, , models] = data;
  const coverage = forecast.coverage_p10_p90_holdout;
  const need = plan && economics ? butadieneNeed(plan, economics) : [];
  const age = monthsBetween(forecast.last_month, todayIso());

  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start">
        <section className="card px-5 py-4" aria-label="Butadiene price">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="panel-title">Butadiene, USD per ton</h2>
              <p className="panel-note">Monthly price in Southeast Asia, known up to {formatMonth(forecast.last_month)}.</p>
            </div>
            <Segmented label="History shown" options={RANGES} value={range} onChange={setRange} />
          </div>
          <ForecastChart
            rows={rows}
            color={PRIMARY}
            names={{ actual: 'Known', forecast: 'Expected', band: 'Low to high' }}
            format={formatPrice}
            height={320}
          />
          {(age > 2 || (coverage !== null && coverage < 0.7)) && (
            <p className="mt-3 rounded-lg bg-amber-50 px-3.5 py-2.5 text-[13px] leading-5 text-amber-900">
              {age > 2 && `The price file ends ${age} months ago; newer prices would make this forecast better. `}
              {coverage !== null && coverage < 0.7 && `The range is too narrow: it should hold 80% of the months, but in the latest test months only ${Math.round(coverage * 100)}% of the prices fell inside it.`}
            </p>
          )}
        </section>

        <div className="space-y-4">
          <section className="card overflow-hidden" aria-label="Forecast per month">
            <h2 className="panel-title px-5 pb-3 pt-4">Forecast per month</h2>
            <table className="data-table">
              <thead><tr><th>Month</th><th className="num" title="P10: one month in ten is cheaper">Low</th><th className="num">Expected</th><th className="num" title="P90: one month in ten is dearer">High</th></tr></thead>
              <tbody>
                {forecast.forecasts.map((m) => (
                  <tr key={m.target_month}>
                    <td className="whitespace-nowrap">{formatMonth(monthOf(m.target_month))}</td>
                    <td className="num">{formatRounded(m.p10)}</td>
                    <td className="num font-medium text-slate-900">{formatRounded(m.p50)}</td>
                    <td className="num">{formatRounded(m.p90)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {need.length > 0 && (
            <section className="card overflow-hidden" aria-label="Butadiene for the current plan">
              <div className="px-5 pb-3 pt-4">
                <h2 className="panel-title">To buy for {planName ?? 'the current plan'}</h2>
                <p className="panel-note">Counting {economics!.butadiene_per_ton} t of butadiene per ton of rubber, an assumption.</p>
              </div>
              <table className="data-table">
                <thead><tr><th>Month</th><th className="num">Tons</th><th className="num">Expected cost</th></tr></thead>
                <tbody>
                  {need.map((m) => (
                    <tr key={m.month}>
                      <td className="whitespace-nowrap">{formatMonth(m.month)}</td>
                      <td className="num">{formatRounded(m.tons)}</td>
                      <td className="num">
                        <span className="font-medium text-slate-900">{formatUsd(m.cost.base)}</span>
                        <span className="block text-xs text-slate-500">{formatUsd(m.cost.low)} to {formatUsd(m.cost.high)}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </div>
      </div>

      <Details
        title="How good is this forecast?"
        note={`On average it was ${formatPrice(forecast.validation_mae)} off, against ${formatPrice(forecast.naive_mae)} for assuming that the price stays as it is.`}
      >
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Model</th><th className="num">Average error</th><th className="num">1 month ahead</th><th className="num">2 months</th><th className="num">3 months</th>
                <th className="num">4 months</th><th className="num">In the latest tests</th>
              </tr>
            </thead>
            <tbody>
              {[...models.models].sort((a, b) => a.mae - b.mae).map((m) => (
                <tr key={m.model}>
                  <td>{m.model}{m.champion && <span className="chip ml-2 bg-ube-600 text-white">In use</span>}</td>
                  {[m.mae, m.mae_h1, m.mae_h2, m.mae_h3, m.mae_h4, m.mae_holdout].map((value, i) => (
                    <td key={i} className={`num ${i === 0 ? 'font-medium text-slate-900' : ''}`}>{value === null ? '-' : formatPrice(value)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="border-t border-slate-100 px-5 py-3 text-xs leading-5 text-slate-600">
          Every model forecast past months it had not seen. The one in use was chosen on the earlier tests; the latest four starting months were kept apart to judge it.
        </p>
      </Details>
    </div>
  );
}
