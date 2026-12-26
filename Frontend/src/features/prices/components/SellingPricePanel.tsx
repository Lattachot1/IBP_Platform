'use client';

import { useMemo, useState } from 'react';

import { ForecastChart } from '@/components/charts/ForecastChart';
import { Details } from '@/components/ui/Details';
import { GroupName } from '@/components/ui/GroupName';
import { Segmented } from '@/components/ui/Segmented';
import { dispOf, gradeColor, groupOfProduct } from '@/features/optimize/grades';
import { formatMonth, formatPrice, formatShare } from '@/lib/format';
import { useLoad } from '@/lib/useLoad';

import { PRICE_CASES, getPriceForecast, getPriceHistory, getPriceModels, type Economics, type PriceCase, type PriceModel } from '../api';
import { priceRows } from '../outlook';
import { PriceProblem } from './PriceProblem';

type Path = 'flat' | PriceCase;
const PATHS: { id: Path; label: string; hint: string }[] = [{ id: 'flat', label: 'As it is now', hint: 'Butadiene stays at its last price' }, ...PRICE_CASES];

/** The selling price of a grade beside butadiene, and how good the forecast is. */
export function SellingPricePanel({ economics }: { economics: Economics | null }) {
  const { data: about, error, reload } = useLoad(getPriceModels);
  const [chosen, setChosen] = useState<string | null>(null);
  const [path, setPath] = useState<Path>('base');
  const product = chosen ?? about?.models[0]?.product_id ?? null;
  if (error) return <PriceProblem error={error} onRetry={reload}>No selling prices</PriceProblem>;
  if (!about || !product) return <p className="card px-5 py-4 text-sm text-slate-600">Loading the selling prices</p>;
  const model = about.models.find((m) => m.product_id === product)!;
  const held = Object.entries(economics?.held_prices ?? {});

  return (
    <div className="space-y-4">
      <section className="card px-5 py-4" aria-label="Selling price">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <Segmented
            label="Product"
            showLabel
            value={product}
            onChange={setChosen}
            options={about.models.map((m) => ({ id: m.product_id, label: <GroupName group={groupOfProduct(m.product_id)} /> }))}
          />
          <Segmented label="Butadiene from now on" showLabel value={path} onChange={setPath} options={PATHS} />
        </div>
        <PriceChart key={product} product={product} path={path} model={model} />
        {held.length > 0 && (
          <p className="mt-3 text-xs text-slate-600">
            {held.map(([group, last]) => `${dispOf(group)} was sold too rarely for a forecast: its last price is used, ${formatPrice(last.price)} in ${formatMonth(last.month)}.`).join(' ')}
          </p>
        )}
      </section>

      <Details title="How good are these forecasts?" note="The average error of each forecast on past months it had not seen, beside simply repeating the last price.">
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Product</th><th>Model in use</th><th className="num">Average error</th><th className="num">Repeating the last price</th>
                <th className="num">In the latest tests</th><th className="num" title="It should be 80%">Inside the range</th>
              </tr>
            </thead>
            <tbody>
              {about.models.map((m) => (
                <tr key={m.product_id}>
                  <td><GroupName group={groupOfProduct(m.product_id)} /></td>
                  <td>{modelName(m.champion)}</td>
                  <td className="num font-medium text-slate-900">{formatShare(m.mape)}</td>
                  <td className="num">{formatShare(m.naive_mape)}</td>
                  <td className="num">{formatShare(m.mape_holdout)}</td>
                  <td className="num">{formatShare(m.coverage_empirical, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="border-t border-slate-100 px-5 py-3 text-xs leading-5 text-slate-600">
          The range should hold 80% of the months. In the latest four tests it held fewer for most products, so real prices can move further than the shaded area shows.
        </p>
      </Details>
    </div>
  );
}

/** 'BD pass-through(lag1-2)' -> what it does */
function modelName(name: string): string {
  if (name.startsWith('BD pass-through')) return 'Follows butadiene with a delay of 1 to 2 months';
  if (name.startsWith('Naive')) return 'Last price repeated';
  return name;
}

function PriceChart({ product, path, model }: { product: string; path: Path; model: PriceModel }) {
  const { data, error, loading, reload } = useLoad(() => Promise.all([getPriceHistory(product), getPriceForecast(product, path)]), path);
  const rows = useMemo(() => (data ? priceRows(data[0].months, data[1], 36) : []), [data]);
  if (error) return <PriceProblem error={error} onRetry={reload} />;
  const forecast = data?.[1];
  const group = groupOfProduct(product);
  const last = forecast ? forecast.forecast.length - 1 : 0;
  return (
    <div className={loading ? 'opacity-60' : ''} aria-busy={loading}>
      <ForecastChart
        rows={rows}
        color={gradeColor(group)}
        names={{ actual: `${dispOf(group)}, sold at`, forecast: 'Forecast', band: 'Its range', second: 'Butadiene' }}
        format={formatPrice}
        height={320}
      />
      {forecast && (
        <p className="mt-3 text-sm text-slate-700">
          {dispOf(group)} sold at {formatPrice(model.last_price)} a ton in {formatMonth(model.trained_through)}. With butadiene {path === 'flat' ? 'as it is now' : `on its ${path === 'base' ? 'expected' : path} path`},{' '}
          <strong className="font-semibold text-slate-900">{formatPrice(forecast.forecast[last])} is forecast for {formatMonth(forecast.periods[last])}</strong>, between {formatPrice(forecast.lower[last])} and {formatPrice(forecast.upper[last])}.
        </p>
      )}
    </div>
  );
}
