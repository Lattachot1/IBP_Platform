import { useCallback, useEffect, useReducer, useRef, useState } from 'react';

import { evaluatePlan } from '@/features/plans/api';
import { describeFailure } from '@/lib/apiClient';

import { editReducer, isEdited, type Step } from './editHistory';
import { draftFromResult, type Draft } from './manualPlan';
import type { PlanRequest } from './types';

interface Job {
  draft: Draft;
  /** a finished edit: it becomes a step to undo */
  keep: boolean;
  /** its cleanings and reactors are worked out already */
  asIs?: boolean;
}

/**
 * A plan edited by hand. Every version is checked by the backend; while the
 * planner drags, one check runs at a time and the newest version goes next.
 */
export function usePlanEditor() {
  const [state, dispatch] = useReducer(editReducer, null);
  /** cleanings follow the campaigns; off: the planner places them */
  const [arrange, setArrange] = useState(true);
  const request = useRef<PlanRequest | null>(null);
  const waiting = useRef<Job | null>(null);
  const busy = useRef(false);
  /** goes up whenever the screen shows something no running check belongs to */
  const run = useRef(0);
  const arranged = useRef(arrange);
  arranged.current = arrange;

  useEffect(() => () => { run.current += 1; }, []);

  const drop = useCallback(() => {
    run.current += 1;
    waiting.current = null;
    busy.current = false;
  }, []);

  const open = useCallback((planRequest: PlanRequest, step: Step) => {
    drop();
    request.current = planRequest;
    dispatch({ type: 'open', step });
  }, [drop]);

  const check = useCallback(async (job: Job) => {
    waiting.current = job;
    if (busy.current || !request.current) return;
    busy.current = true;
    const mine = run.current;
    dispatch({ type: 'check' });
    while (waiting.current) {
      const { draft, keep, asIs }: Job = waiting.current;
      waiting.current = null;
      try {
        const withCleanings = arranged.current && !asIs;
        const result = await evaluatePlan(request.current, draft, { arrange: withCleanings });
        if (mine !== run.current) return;
        const step = { draft: keep && withCleanings ? draftFromResult(result) : draft, result };
        dispatch({ type: 'checked', step, keep, latest: !waiting.current });
      } catch (err) {
        if (mine !== run.current) return;
        waiting.current = null;
        dispatch({ type: 'failed', error: describeFailure(err) });
      }
    }
    busy.current = false;
  }, []);

  /** On screen at once, with its figures as soon as they are there. */
  const preview = useCallback((draft: Draft) => {
    dispatch({ type: 'show', draft });
    void check({ draft, keep: false });
  }, [check]);

  const commit = useCallback((draft: Draft, asIs = false) => {
    dispatch({ type: 'show', draft });
    void check({ draft, keep: true, asIs });
  }, [check]);

  const jump = useCallback((type: 'undo' | 'redo' | 'reset' | 'restore') => {
    drop();
    dispatch({ type });
  }, [drop]);

  /** To any of the versions, for instance the one that was on screen before the changes were discarded. */
  const goTo = useCallback((step: number) => {
    drop();
    dispatch({ type: 'go', step });
  }, [drop]);

  return { state, edited: isEdited(state), arrange, setArrange, open, preview, commit, jump, goTo };
}

export type PlanEditor = ReturnType<typeof usePlanEditor>;
