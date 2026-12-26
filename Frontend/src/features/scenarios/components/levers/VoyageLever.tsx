import { useId } from 'react';

import { Slider } from '@/components/ui/Slider';
import { formatRounded, plural } from '@/lib/format';

import type { ScenarioSession } from '../../ScenarioSession';
import { Lever } from './Lever';

/** Ships to customers that take longer. It changes when goods arrive, not what the plant does. */
export function VoyageLever({ session, countries }: { session: ScenarioSession; countries: { code: string; name: string; tons: number }[] }) {
  const { scenario, change } = session;
  const id = useId();
  const voyage = scenario.voyage ?? { days: 0, country: null };
  return (
    <Lever title="Ships to customers" changed={voyage.days > 0} onReset={() => change({ voyage: null })}>
      <label htmlFor={id} className="field-label">Destination</label>
      <select id={id} className="field mb-3 w-full" value={voyage.country ?? ''} onChange={(e) => change({ voyage: { ...voyage, country: e.target.value || null } })}>
        <option value="">Every country</option>
        {countries.map(({ code, name, tons }) => <option key={code} value={code}>{name}, {formatRounded(tons)} t</option>)}
      </select>
      <Slider label="Arrive later by" min={0} max={30} value={voyage.days} format={(days) => plural(days, 'day')} onChange={(days) => change({ voyage: { ...voyage, days } })} />
    </Lever>
  );
}
