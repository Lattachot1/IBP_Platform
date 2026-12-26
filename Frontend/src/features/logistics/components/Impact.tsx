import { useState } from 'react';
import { CheckCircle2, Factory, Ship, TriangleAlert, type LucideIcon } from 'lucide-react';

import { Segmented } from '@/components/ui/Segmented';
import { figuresOf } from '@/features/plans/figures';
import { Replan } from '@/features/scenarios/components/Replan';
import { tellScenario } from '@/features/scenarios/effects';
import { describe } from '@/features/scenarios/scenario';
import type { ScenarioSession } from '@/features/scenarios/ScenarioSession';
import { formatPrice, formatRounded, plural } from '@/lib/format';

import { deliveryFigures, type DestinationImpact } from '../deliveries';
import type { Logistics } from '../useLogistics';
import { placeTitle } from './GlobeStage';

const LISTED = 8;

/** "Chennai, India (5); Germany (3)" */
const hardest = (impact: DestinationImpact[]) =>
  impact.filter((row) => row.delayed > 0).slice(0, 3).map((row) => `${row.place ? placeTitle(row.place) : row.name} (${row.delayed})`).join('; ');

function Line({ icon: Icon, tone, children }: { icon: LucideIcon; tone: string; children: React.ReactNode }) {
  return <p className="mt-1.5 flex items-start gap-2 text-sm leading-6 text-slate-800"><Icon className={`mt-1 h-4 w-4 shrink-0 ${tone}`} aria-hidden="true" /><span>{children}</span></p>;
}

/** What the delay does: at the factory, at sea, and for whom. */
export function Impact({ session, logistics }: { session: ScenarioSession; logistics: Logistics }) {
  const { base, scenario, words, kept, fresh, changesPlan, isActive, economics } = session;
  const { change, impact, before, after, version, setVersion } = logistics;
  if (!base || !kept || !change || !before || !after) return null;
  const late = deliveryFigures(before);
  const result = version === 'fresh' ? fresh!.result : kept.result;
  const factory = tellScenario(scenario, { result: base.result, figures: figuresOf(base.result, economics) }, { result, figures: figuresOf(result, economics) }, { limit: 4 });
  const hit = change.delayed + change.lost;
  const nobody = hit === 0;
  return (
    <div className="px-5 py-4" aria-live="polite">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 className="panel-title">{describe(scenario, words!).join('; ') || 'What a delay does'}</h2>
        {fresh && changesPlan && <Segmented<'kept' | 'fresh'> label="Schedule" value={version} onChange={setVersion} options={[{ id: 'kept', label: 'Plan kept' }, { id: 'fresh', label: 'New plan' }]} />}
      </div>
      {!isActive ? (
        <p className="panel-note">
          In the current plan {formatRounded(late.late)} of {formatRounded(late.orders)} orders arrive later than planned, because they are not ready on their loading date.
          Move a lever to see what a delay on the way in or out would add.
        </p>
      ) : (
        <div className={kept.pending ? 'opacity-60 transition-opacity' : ''}>
          {changesPlan && <Line icon={Factory} tone={factory.worse ? 'text-amber-600' : 'text-emerald-600'}>At the factory: {factory.text}</Line>}
          <Line icon={nobody ? CheckCircle2 : changesPlan ? TriangleAlert : Ship} tone={nobody ? 'text-emerald-600' : 'text-amber-600'}>
            For customers: {nobody ? 'no order arrives later than in the current plan.' : (
              <>
                {[
                  change.delayed > 0 && `${plural(change.delayed, 'order')} ${change.delayed === 1 ? 'arrives' : 'arrive'} later than in the current plan, by ${plural(Math.max(1, Math.round(change.meanDays)), 'day')} on average`,
                  change.lost > 0 && `${plural(change.lost, 'order')} ${change.lost === 1 ? 'is' : 'are'} no longer made before the plan ends`,
                ].filter(Boolean).join(', and ')}.
                {' '}{hit > 1 ? 'Together' : 'That is'} {formatRounded(change.delayedTons)} t{impact[1]?.delayed ? `, most of it for ${hardest(impact)}` : ` for ${hardest(impact)}`}.
              </>
            )}
            {change.sooner > 0 && ` ${plural(change.sooner, 'order')} ${change.sooner === 1 ? 'arrives' : 'arrive'} sooner.`}
          </Line>
          {kept.error && <p role="alert" className="mt-1.5 text-sm text-rose-700">This could not be worked out: {kept.error}</p>}
          {changesPlan && !fresh && <div className="mt-3 max-w-xl text-sm text-slate-600"><Replan session={session} note={false} /></div>}
        </div>
      )}
    </div>
  );
}

/** Every destination of the plan, the most delayed first. */
export function DestinationTable({ logistics, isActive, selected, onSelect }: {
  logistics: Logistics; isActive: boolean; selected: string | null; onSelect: (route: string | null) => void;
}) {
  const [all, setAll] = useState(false);
  const { impact } = logistics;
  const rows = all ? impact : impact.slice(0, LISTED);
  return (
    <>
      <div className="table-scroll">
        <table className="data-table min-w-[680px]">
          <thead>
            <tr>
              <th scope="col">Destination</th><th scope="col" className="num">Orders</th><th scope="col" className="num">Tons</th>
              <th scope="col" className="num" title="From the factory gate to arrival">Usual days</th><th scope="col" className="num" title="Average of the billed freight">Freight</th><th scope="col" className="num">Arrive late</th>
              {isActive && <th scope="col" className="num">Later than in the plan</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const chosen = row.id === selected;
              return (
                <tr key={row.id} className={chosen ? 'bg-ube-50' : undefined}>
                  <td>
                    {row.byTruck || !row.place ? <span>{row.name}{row.byTruck && <span className="ml-2 text-xs text-slate-600">by truck</span>}</span>
                      : <button type="button" className="text-left font-medium text-ube-600 hover:underline" aria-pressed={chosen} onClick={() => onSelect(chosen ? null : row.id)}>{placeTitle(row.place)}</button>}
                  </td>
                  <td className="num">{formatRounded(row.orders)}</td>
                  <td className="num">{formatRounded(row.tons)}</td>
                  <td className="num">{formatRounded(row.usualDays)}</td>
                  <td className="num">{row.freightUsd > 0 ? `${formatPrice(row.freightUsd / row.tons)}/t` : '-'}</td>
                  <td className="num">{row.late ? formatRounded(row.late) : '-'}</td>
                  {isActive && (
                    <td className={`num font-medium ${row.delayed ? 'text-rose-700' : 'text-slate-500'}`}>
                      {row.delayed ? `${plural(row.delayed, 'order')}, ${row.worstDays === null ? 'some not made' : `up to ${plural(row.worstDays, 'day')}`}` : 'none'}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {impact.length > LISTED && <button type="button" className="link px-5 py-3 text-xs" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${impact.length} destinations`}</button>}
    </>
  );
}
