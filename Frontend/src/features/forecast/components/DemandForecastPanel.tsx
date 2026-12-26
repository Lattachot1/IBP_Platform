'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';

import { ForecastChart } from '@/components/charts/ForecastChart';
import { GroupName } from '@/components/ui/GroupName';
import { Segmented } from '@/components/ui/Segmented';
import { Slider } from '@/components/ui/Slider';
import { Tile, Tiles } from '@/components/ui/Tile';
import { getForecastGrid, type ForecastCell } from '@/features/coverage/api';
import { dispOf, gradeColor, groupOfProduct } from '@/features/optimize/grades';
import { addMonths, monthOf, monthsBetween, todayIso } from '@/lib/dates';
import { formatMonth, formatRounded, formatShare, plural } from '@/lib/format';
import { useLoad } from '@/lib/useLoad';

import { fetchForecast, fetchHistory, type ForecastResponse, type GradeModel, type HistoryResponse } from '../api';
import { HORIZON_MAX, defaultHorizon, leastHorizon } from '../horizon';
import { SHORT_MONTHS, demandRows, modelFor, monthsAhead, outsideRange } from '../outlook';

const MONTHS_SHOWN = 36;
const sum = (tons: number[]) => tons.reduce((total, t) => total + t, 0);

/** One product group: what was billed, what the model expects, and what the plan counts on. */
export function DemandForecastPanel({ models }: { models: GradeModel[] }) {
  const [product, setProduct] = useState(models[0].product_id);
  const model = models.find((m) => m.product_id === product)!;
  const [horizon, setHorizon] = useState(() => defaultHorizon(model.trained_through));
  const { data, error, loading, reload } = useLoad(() => Promise.all([fetchHistory(product), fetchForecast(product, HORIZON_MAX)]), product);
  const { data: planning } = useLoad(() => getForecastGrid(monthOf(todayIso()), 12));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <Segmented
          label="Product group"
          showLabel
          value={product}
          onChange={setProduct}
          options={models.map((m) => ({ id: m.product_id, label: <GroupName group={groupOfProduct(m.product_id)} /> }))}
        />
        <div className="w-full sm:w-64">
          <Slider
            label="Forecast up to" value={horizon} min={leastHorizon(model.trained_through)} max={HORIZON_MAX}
            format={(months) => formatMonth(addMonths(model.trained_through, months))} onChange={setHorizon}
          />
        </div>
      </div>
      {error && (
        <div role="alert" className="card flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-sm text-slate-700">
          <span>The forecast could not be loaded: {error}</span>
          <button type="button" className="btn btn-sm" onClick={() => void reload()}>Try again</button>
        </div>
      )}
      {!data && !error && <p className="card px-5 py-4 text-sm text-slate-600">Loading the forecast</p>}
      {data && !error && (
        <div className={`space-y-4 ${loading ? 'opacity-60' : ''}`} aria-busy={loading}>
          <Outlook history={data[0]} forecast={data[1]} model={models.find((m) => m.product_id === data[1].product_id) ?? model} horizon={horizon} planning={planning} />
        </div>
      )}
    </div>
  );
}

function Outlook({ history, forecast, model, horizon, planning }: {
  history: HistoryResponse;
  forecast: ForecastResponse;
  model: GradeModel;
  horizon: number;
  /** the orders and the forecast the plan is made with; null while they are not known */
  planning: ForecastCell[] | null;
}) {
  const rows = useMemo(() => demandRows(history.months, forecast, horizon, MONTHS_SHOWN), [history, forecast, horizon]);
  const group = groupOfProduct(forecast.product_id);
  const months = monthsAhead(forecast, horizon, planning);
  const [first, last] = [months[0].month, months[months.length - 1].month];
  const expected = sum(months.map((m) => m.expected));
  const lastYear = history.months.slice(-12);
  const ordered = sum(months.map((m) => m.ordered ?? 0));
  const compared = months.some((m) => m.ordered !== null || m.planned !== null);
  const distance = monthsBetween(model.trained_through, first);
  const age = monthsBetween(model.trained_through, todayIso());

  return (
    <>
      <Tiles label="Forecast in figures">
        <Tile
          label={first === last ? `Expected in ${formatMonth(first)}` : `Expected, ${formatMonth(first)} to ${formatMonth(last)}`} value={formatRounded(expected)} unit="t"
          detail={`${formatRounded(expected / months.length)} t in an average month`}
        />
        <Tile label="Billed so far" value={formatRounded(sum(lastYear.map((m) => m.tons)) / lastYear.length)} unit="t a month" detail={`Average of the ${plural(lastYear.length, 'month')} up to ${formatMonth(model.trained_through)}`} />
        {compared && <Tile label="Already ordered" value={formatRounded(ordered)} unit="t" detail={`${formatShare(ordered / expected, 0)} of what is expected, shipped orders included`} />}
        <Tile
          label="Average error" value={formatShare(modelFor(model, distance).wape)} unit="of demand"
          detail={`On past months, ${distance > SHORT_MONTHS ? `${SHORT_MONTHS + 1} to ${HORIZON_MAX}` : `1 to ${SHORT_MONTHS}`} months ahead`}
        />
      </Tiles>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_380px] xl:items-start">
        <section className="card px-5 py-4" aria-label="Demand per month">
          <h2 className="panel-title">{dispOf(group)}, tons per month</h2>
          <p className="panel-note mb-3">
            Learned from {model.months} months of billing, up to {formatMonth(model.trained_through)}. Real demand should fall inside the range in {forecast.interval.level_pct}% of the months.
          </p>
          <ForecastChart
            rows={rows} color={gradeColor(group)} height={320} format={formatRounded}
            names={{ actual: 'Billed', forecast: 'Forecast', band: 'Expected range' }}
          />
          {age > 2 && (
            <p className="mt-3 rounded-lg bg-amber-50 px-3.5 py-2.5 text-[13px] leading-5 text-amber-900">
              The billing file ends {age} months ago; newer months would make this forecast better.
            </p>
          )}
        </section>

        <section className="card overflow-hidden" aria-label="Forecast per month">
          <div className="px-5 pb-3 pt-4">
            <h2 className="panel-title">Forecast per month, in tons</h2>
            {compared && <p className="panel-note">The plan is made with the forecast on the <Link href="/planning-data" className="link">Planning data</Link> page.</p>}
          </div>
          <table className="data-table [&_td]:px-3 [&_th]:px-3 [&_tr>:first-child]:pl-5 [&_tr>:last-child]:pr-5">
            <thead>
              <tr>
                <th>Month</th><th className="num">Expected</th>
                {compared && <><th className="num" title="Orders due in the month, shipped ones included">Ordered</th><th className="num">In the plan</th></>}
              </tr>
            </thead>
            <tbody>
              {months.map((m) => {
                const outside = outsideRange(m);
                return (
                  <tr key={m.month} className="align-top">
                    <td className="whitespace-nowrap">{formatMonth(m.month)}</td>
                    <td className="num">
                      <span className="font-medium text-slate-900">{formatRounded(m.expected)}</span>
                      <span className="block whitespace-nowrap text-xs text-slate-600">{formatRounded(m.low)} to {formatRounded(m.high)}</span>
                    </td>
                    {compared && (
                      <>
                        <td className="num">{formatRounded(m.ordered)}</td>
                        <td className="num">
                          {formatRounded(m.planned)}
                          {outside && <span className="block whitespace-nowrap text-xs font-medium text-amber-800">{outside} the range</span>}
                        </td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      </div>
    </>
  );
}
