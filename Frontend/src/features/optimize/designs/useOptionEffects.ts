import { useEffect, useRef, useState } from 'react';

import { evaluatePlan } from '@/features/plans/api';
import { figuresOf } from '@/features/plans/figures';

import type { Draft } from '../manualPlan';
import type { PlanSession } from '../PlanSession';
import type { OptimizeResult, PlanRequest } from '../types';

/** What the plan would gain or lose with a change that has not been made yet. */
export interface Effect {
  /** orders on time, more (+) or fewer (-) than now */
  onTime: number;
  lateTons: number;
  /** a plant rule that is kept now and would be broken */
  breaks: string | null;
}

interface Outcome {
  onTime: number;
  lateTons: number;
  conflicts: string[];
}

export interface Option {
  key: string;
  draft: Draft;
}

const AT_ONCE = 2;
const PAUSE_MS = 200;

function outcomeOf(result: OptimizeResult): Outcome {
  const { onTime, lateTons } = figuresOf(result, null);
  return { onTime, lateTons, conflicts: result.checks.filter((c) => c.level === 'conflict').map((c) => c.text) };
}

export function effectOf(now: Outcome, then: Outcome): Effect {
  const known = new Set(now.conflicts);
  return {
    onTime: then.onTime - now.onTime,
    lateTons: then.lateTons - now.lateTons,
    breaks: then.conflicts.length > now.conflicts.length ? then.conflicts.find((text) => !known.has(text)) ?? then.conflicts[0] : null,
  };
}

/** Works out every option on the backend while the planner is still choosing. Undefined: not known yet. */
export function useOptionEffects(session: PlanSession, options: Option[]): Record<string, Effect | undefined> {
  const { plan, origin, editor } = session;
  const known = useRef<{ request: PlanRequest | null; arrange: boolean; outcomes: Map<string, Outcome> }>({ request: null, arrange: true, outcomes: new Map() });
  const [, redraw] = useState(0);
  const request = origin?.request ?? null;
  const { arrange } = editor;
  if (known.current.request !== request || known.current.arrange !== arrange) known.current = { request, arrange, outcomes: new Map() };
  const { outcomes } = known.current;

  const texts = options.map((o) => JSON.stringify(o.draft));
  const wanted = texts.join('\n');
  /** a drag or a check is going on: wait for the plan it ends with */
  const settled = !!plan && !plan.checking && plan.result === plan.steps[plan.at].result;

  useEffect(() => {
    if (!settled || !request) return;
    let stopped = false;
    const queue = Array.from(new Set(wanted.split('\n'))).filter((text) => text && !outcomes.has(text));
    const work = async () => {
      for (let text = queue.shift(); text && !stopped; text = queue.shift()) {
        try {
          outcomes.set(text, outcomeOf(await evaluatePlan(request, JSON.parse(text), { arrange })));
        } catch {
          return;                                   // the buttons still work, only without their forecast
        }
        if (!stopped) redraw((n) => n + 1);
      }
    };
    const timer = window.setTimeout(() => { for (let i = 0; i < AT_ONCE; i += 1) void work(); }, PAUSE_MS);
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [wanted, settled, request, arrange, outcomes]);

  if (!plan) return {};
  const now = outcomeOf(plan.steps[plan.at].result);
  return Object.fromEntries(options.map((o, i) => {
    const then = outcomes.get(texts[i]);
    return [o.key, then && effectOf(now, then)];
  }));
}
