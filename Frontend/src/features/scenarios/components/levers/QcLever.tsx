import { Slider } from '@/components/ui/Slider';
import { plural } from '@/lib/format';

import type { ScenarioSession } from '../../ScenarioSession';
import { Lever } from './Lever';

/** Days between production and release. */
export function QcLever({ session }: { session: ScenarioSession }) {
  const { base, scenario, change } = session;
  const usual = base!.result.planning?.qc_days ?? 5;
  return (
    <Lever title="Quality control" changed={scenario.qcDays !== null} onReset={() => change({ qcDays: null })}>
      <Slider label="From production to release" min={1} max={14} value={scenario.qcDays ?? usual} format={(days) => plural(days, 'day')} onChange={(days) => change({ qcDays: days === usual ? null : days })} />
    </Lever>
  );
}
