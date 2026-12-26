import type { OptimizeResult, PlanChanges } from '@/features/optimize/types';
import { evaluatePlan, type SavedPlan } from '@/features/plans/api';

import { mergeChanges } from './scenario';

const REMEMBERED = 60;
const answers = new WeakMap<OptimizeResult, Map<string, Promise<OptimizeResult>>>();

/** The current plan with changes, its schedule kept. Answers are remembered until the plan or its data are read again. */
export function keptPlan(plan: SavedPlan, result: OptimizeResult, changes: PlanChanges | null): Promise<OptimizeResult> {
  if (!changes) return Promise.resolve(result);
  const known = answers.get(result) ?? new Map<string, Promise<OptimizeResult>>();
  answers.set(result, known);
  const key = JSON.stringify(changes);
  const before = known.get(key);
  if (before) return before;
  const answer = evaluatePlan(plan.request, plan.draft, { changes: mergeChanges(plan.request.changes, changes)! });
  known.set(key, answer);
  if (known.size > REMEMBERED) known.delete(known.keys().next().value!);
  answer.catch(() => known.delete(key));                // ask again next time
  return answer;
}
