import { DayLines } from '@/components/charts/DayLines';
import { VERSION } from '@/components/charts/theme';
import type { GradeMeta } from '@/features/optimize/types';
import { CampaignStrip, StripAxis, stripNote } from '@/features/plans/CampaignStrip';
import { marginOf } from '@/features/plans/figures';
import { lostDays, tonsWaiting } from '@/features/plans/schedule';
import type { Economics } from '@/features/prices/api';
import { addDays } from '@/lib/dates';
import { formatShortDay, formatUsd } from '@/lib/format';

import type { ScenarioSession } from '../ScenarioSession';
import { deliveriesOf, tankLevels } from '../supply';
import type { Version } from './Comparison';

/** How many tons wait for their truck or ship, day by day. */
export function WaitingChart({ versions }: { versions: Version[] }) {
  const waiting = versions.map((v) => tonsWaiting(v.result));
  const rows = versions[0].result.days.map((day, i) => ({ iso: day.iso, ...Object.fromEntries(versions.map((v, k) => [v.id, waiting[k][i] ?? null])) }));
  return (
    <section className="card px-5 py-4" aria-label="Orders past their loading date">
      <h2 className="panel-title">Orders past their loading date, in tons</h2>
      <p className="panel-note mb-3">What should have left the factory by that day and is not ready.</p>
      <DayLines rows={rows} series={versions.map((v) => ({ key: v.id, label: v.label, color: v.color, reference: v.id === 'current' }))} />
    </section>
  );
}

/** Butadiene in the tanks with the cargo on time and late. */
export function TankChart({ session }: { session: ScenarioSession }) {
  const { base, kept, fresh, supply, scenario, perTon } = session;
  const late = supply?.cargoes.find((c) => c.number === scenario.cargo?.number);
  if (!base || !supply || !late || !scenario.cargo?.days) return null;
  const planned = tankLevels(base.result, perTon, deliveriesOf(supply, null));
  const keptDays = kept?.result.disruptions?.butadiene?.days;
  const freshDays = fresh?.result.disruptions?.butadiene?.days;
  const rows = base.result.days.map((day, i) => ({ iso: day.iso, current: planned[i], kept: keptDays?.[i]?.level ?? null, fresh: freshDays?.[i]?.level ?? null }));
  const empty = kept?.result.disruptions?.butadiene?.first_short_day;
  const lastDay = base.result.days[base.result.days.length - 1].iso;
  const arrival = addDays(late.date, scenario.cargo.days);
  return (
    <section className="card px-5 py-4" aria-label="Butadiene in the tanks">
      <h2 className="panel-title">Butadiene in the tanks, in tons</h2>
      <p className="panel-note mb-3">
        {empty ? `Without a reaction the tanks are empty from ${formatShortDay(empty)}${arrival <= lastDay ? ` until the cargo comes on ${formatShortDay(arrival)}` : ''}.` : 'The reserve covers the delay.'}
        {' '}Example deliveries, not client data.
      </p>
      <DayLines
        rows={rows}
        series={[
          { key: 'current', label: 'Cargo on time', color: VERSION.current, reference: true },
          { key: 'kept', label: 'Plan kept', color: VERSION.kept },
          ...(freshDays ? [{ key: 'fresh', label: 'New plan', color: VERSION.fresh }] : []),
        ]}
        marks={[
          { iso: late.date, label: 'planned', color: VERSION.current },
          ...(arrival <= lastDay ? [{ iso: arrival, label: 'arrives', color: VERSION.kept }] : []),
        ]}
      />
    </section>
  );
}

/** The margin of each plan from the low to the high butadiene price, with the price of the scenario marked. */
export function MarginRange({ versions, economics }: { versions: Version[]; economics: Economics }) {
  const rows = versions.map((v) => {
    const at = (which: 'low' | 'base' | 'high') => marginOf(v.result, economics, which);
    return { ...v, low: at('low'), base: at('base'), high: at('high'), here: v.figures.margin ?? at('base') };
  });
  const all = rows.flatMap((r) => [r.low, r.base, r.high, r.here]);
  const [from, to] = [Math.min(...all), Math.max(...all)];
  const pad = (to - from) * 0.08 || 1;
  const x = (usd: number) => `${((usd - from + pad) / (to - from + 2 * pad)) * 100}%`;
  return (
    <section className="card px-5 py-4" aria-label="Margin over butadiene">
      <h2 className="panel-title">Margin over butadiene, from a low to a high butadiene price</h2>
      <p className="panel-note">The dot is the price of this scenario. Other costs are not in the client files.</p>
      <ul className="mt-4 space-y-4">
        {rows.map((row) => {
          const [left, right] = [Math.min(row.low, row.high), Math.max(row.low, row.high)];
          return (
            <li key={row.id} title={`Low price ${formatUsd(row.low)}, expected ${formatUsd(row.base)}, high price ${formatUsd(row.high)}`}>
              <div className="flex items-baseline justify-between gap-3 text-[13px]">
                <span className="text-slate-700">{row.label}</span>
                <span className="tabular-nums text-slate-600"><span className="font-semibold text-slate-900">{formatUsd(row.here)}</span>, between {formatUsd(left)} and {formatUsd(right)}</span>
              </div>
              <div className="relative mt-1.5 h-4" aria-hidden="true">
                <span className="absolute inset-x-0 top-1/2 h-px bg-slate-200" />
                <span className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full" style={{ left: x(left), width: `calc(${x(right)} - ${x(left)})`, background: row.color, opacity: 0.35 }} />
                <span className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white" style={{ left: x(row.here), background: row.color }} />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The schedules under each other; the kept one only when days of it are lost. */
export function ScheduleCompare({ versions, grades }: { versions: Version[]; grades: GradeMeta[] }) {
  const shown = versions.filter((v) => v.id !== 'kept' || lostDays(v.result).length > 0);
  return (
    <section className="card px-5 py-4" aria-label="Schedules">
      <h2 className="panel-title">What the plant makes</h2>
      <p className="panel-note">{stripNote(shown.map((v) => v.result))}</p>
      <div className="table-scroll mt-3">
        <div className="grid min-w-[720px] grid-cols-[104px_minmax(0,1fr)] gap-x-4 gap-y-3">
          <span />
          <StripAxis result={versions[0].result} />
          {shown.map((v) => (
            <div key={v.id} className="contents">
              <span className="pt-1.5 text-[13px] font-medium text-slate-900">{v.label}</span>
              <CampaignStrip result={v.result} grades={grades} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
