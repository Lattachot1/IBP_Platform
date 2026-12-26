'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';

import { useLoad } from '@/lib/useLoad';

import { getCurrentPlan, type OpenPlan, type SavedPlan } from './api';
import type { OptimizeResult } from '@/features/optimize/types';

/** The plan every page works from, with its figures as of now. */
export type CurrentPlanState =
  | { status: 'loading' }
  | { status: 'offline'; error: string }
  | { status: 'none' }
  | { status: 'broken'; plan: SavedPlan; problem: string }
  | { status: 'ready'; plan: SavedPlan; result: OptimizeResult };

interface CurrentPlanContext {
  current: CurrentPlanState;
  /** after a plan was saved, or the planning data changed */
  reload: () => Promise<void>;
}

const Context = createContext<CurrentPlanContext>({ current: { status: 'loading' }, reload: async () => undefined });

export function describePlan(open: OpenPlan | null, error: string | null): CurrentPlanState {
  if (!open) return error ? { status: 'offline', error } : { status: 'loading' };
  if (!open.plan) return { status: 'none' };
  if (!open.result) return { status: 'broken', plan: open.plan, problem: open.problem ?? 'The plan could not be opened' };
  return { status: 'ready', plan: open.plan, result: open.result };
}

export function CurrentPlanProvider({ children }: { children: ReactNode }) {
  const { data, error, reload } = useLoad(getCurrentPlan);
  const value = useMemo(() => ({ current: describePlan(data, error), reload }), [data, error, reload]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const useCurrentPlan = () => useContext(Context);
