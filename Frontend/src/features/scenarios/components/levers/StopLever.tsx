import { useId } from 'react';

import { Segmented } from '@/components/ui/Segmented';
import { Slider } from '@/components/ui/Slider';
import type { Pair } from '@/features/optimize/manualPlan';
import { addDays, todayIso } from '@/lib/dates';
import { plural } from '@/lib/format';

import { eventDay } from '../../scenario';
import type { ScenarioSession } from '../../ScenarioSession';
import { Lever } from './Lever';

type Scope = 'all' | Pair;

/** The plant, or one reactor pair, stands still for some days. */
export function StopLever({ session }: { session: ScenarioSession }) {
  const { base, scenario, change } = session;
  const id = useId();
  const { result } = base!;
  const stop = scenario.stop ?? { start: eventDay(result, todayIso()), days: 0, pair: null };
  return (
    <Lever title="Plant stop" changed={stop.days > 0} onReset={() => change({ stop: null })}>
      <Segmented<Scope>
        label="What stops" value={stop.pair ?? 'all'} onChange={(scope) => change({ stop: { ...stop, pair: scope === 'all' ? null : scope } })}
        options={[{ id: 'all', label: 'Whole plant' }, { id: 'RX1-2', label: 'RX1-2' }, { id: 'RX3-4', label: 'RX3-4' }]}
      />
      <label htmlFor={id} className="field-label mt-3">First day</label>
      <input
        id={id} type="date" className="field mb-3 w-full" min={result.start_date} max={addDays(result.start_date, result.horizon_days - 1)} value={stop.start}
        onChange={(e) => e.target.value && change({ stop: { ...stop, start: e.target.value } })}
      />
      <Slider label="Lasts" min={0} max={21} value={stop.days} format={(days) => plural(days, 'day')} onChange={(days) => change({ stop: { ...stop, days } })} />
    </Lever>
  );
}
