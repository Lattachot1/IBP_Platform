import { useId } from 'react';

import { Slider } from '@/components/ui/Slider';
import { todayIso } from '@/lib/dates';
import { formatRounded, formatShortDay, plural } from '@/lib/format';

import type { ScenarioSession } from '../../ScenarioSession';
import { SupplyNote } from '../SupplyNote';
import { Lever } from './Lever';

/** A butadiene cargo that comes late. */
export function CargoLever({ session, withOrigin }: { session: ScenarioSession; withOrigin?: boolean }) {
  const { scenario, change, supply } = session;
  const id = useId();
  const cargoes = supply?.cargoes ?? [];
  const next = cargoes.find((c) => c.date >= todayIso()) ?? cargoes[cargoes.length - 1];
  const cargo = scenario.cargo ?? (next ? { number: next.number, days: 0 } : null);
  return (
    <Lever title="Butadiene deliveries" changed={(scenario.cargo?.days ?? 0) > 0} onReset={() => change({ cargo: null })}>
      {cargo ? (
        <>
          <label htmlFor={id} className="field-label">Cargo</label>
          <select id={id} className="field mb-3 w-full" value={cargo.number} onChange={(e) => change({ cargo: { ...cargo, number: Number(e.target.value) } })}>
            {cargoes.map((c) => <option key={c.number} value={c.number}>{formatShortDay(c.date)}, {formatRounded(c.tons)} t</option>)}
          </select>
          <Slider label="Comes later by" min={0} max={28} value={cargo.days} format={(days) => plural(days, 'day')} onChange={(days) => change({ cargo: { ...cargo, days } })} />
        </>
      ) : <p className="text-sm text-slate-600">This plan needs no cargo before it ends.</p>}
      <div className="mt-2"><SupplyNote session={session} withOrigin={withOrigin} /></div>
    </Lever>
  );
}
