import Link from 'next/link';

import { formatMonth, formatRounded } from '@/lib/format';

import type { MonthDemand } from '../demand';

/** Per month: what customers have ordered, and the forecast still to be ordered. */
export function DemandByMonth({ demand }: { demand: MonthDemand[] }) {
  const longest = Math.max(1, ...demand.map((m) => m.ordered + m.notOrdered));
  const width = (tons: number) => `${(tons / longest) * 100}%`;

  return (
    <section className="card px-5 py-4" aria-labelledby="demand-by-month">
      <h2 id="demand-by-month" className="panel-title">Demand by month</h2>
      <p className="panel-note">Orders by due date, shipped ones included, and the part of the forecast that is not ordered yet.</p>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-[3px] bg-ube-600" /> Ordered</span>
        <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-[3px] bg-ube-300" /> Forecast, not ordered yet</span>
      </div>
      <ul className="mt-4 space-y-4">
        {demand.map((m) => {
          const total = m.ordered + m.notOrdered;
          return (
            <li key={m.month}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="font-medium text-slate-900">{formatMonth(m.month)}</span>
                <span className="font-medium tabular-nums text-slate-900">{formatRounded(total)} t</span>
              </div>
              <div className="mt-1.5 flex h-2.5 gap-0.5" aria-hidden="true">
                {m.ordered > 0 && <span className="rounded-full bg-ube-600" style={{ width: width(m.ordered) }} />}
                {m.notOrdered > 0 && <span className="rounded-full bg-ube-300" style={{ width: width(m.notOrdered) }} />}
              </div>
              <p className="mt-1 text-xs tabular-nums text-slate-600">
                {formatRounded(m.ordered)} t ordered
                {m.hasForecast ? `, ${formatRounded(m.notOrdered)} t still expected` : ', no forecast for this month'}
              </p>
            </li>
          );
        })}
      </ul>
      <p className="mt-4 text-xs text-slate-600">
        The forecast comes from <Link href="/planning-data" className="link">Planning data</Link>.
      </p>
    </section>
  );
}
