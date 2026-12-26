import { OBJECTIVES } from '@/features/optimize/planForm';

import type { ScenarioSession } from '../../ScenarioSession';
import { Lever } from './Lever';

/** What a new plan looks for first. */
export function ObjectiveLever({ session }: { session: ScenarioSession }) {
  const { base, scenario, change } = session;
  const planned = base!.plan.request.objective;
  return (
    <Lever title="A new plan should" changed={scenario.objective !== null} onReset={() => change({ objective: null })}>
      <select aria-label="A new plan should" className="field w-full" value={scenario.objective ?? planned} onChange={(e) => change({ objective: e.target.value === planned ? null : e.target.value })}>
        {OBJECTIVES.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
    </Lever>
  );
}
