import { Play } from 'lucide-react';

import { SolveProgress } from '@/features/plans/SolveProgress';

import type { ScenarioSession } from '../ScenarioSession';

/** Asks the planner for a schedule that knows the scenario, and shows how far it is. */
export function Replan({ session, note = true }: { session: ScenarioSession; note?: boolean }) {
  const { solving, stopWaiting, replan, problem, base } = session;
  if (solving?.mine) return <SolveProgress since={solving.since} limitS={solving.limitS} onStop={stopWaiting} />;
  return (
    <div>
      {note && <p>Let the planner look for a schedule that deals with it. That takes up to {base!.plan.request.time_limit_s} seconds.</p>}
      {problem && <p role="alert" className="mt-2 text-rose-700">{problem}</p>}
      <button type="button" className={`btn btn-primary ${note ? 'mt-3' : ''}`} disabled={!!solving} onClick={() => void replan()}>
        <Play className="h-3.5 w-3.5" aria-hidden="true" />Make a new plan
      </button>
      {solving && <p className="mt-2 text-xs">The planner is still busy with another scenario.</p>}
    </div>
  );
}
