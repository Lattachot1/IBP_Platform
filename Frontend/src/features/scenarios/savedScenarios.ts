import { useCallback, useEffect, useState } from 'react';

import type { PlanFigures } from '@/features/plans/figures';

import type { Scenario } from './scenario';

/** A scenario that was kept to compare it with others, with the figures it had. */
export interface SavedScenario {
  id: string;
  name: string;
  savedAt: string;
  /** the plan it was tried out on */
  planId: number;
  planName: string;
  scenario: Scenario;
  current: PlanFigures;
  kept: PlanFigures;
  fresh: PlanFigures | null;
}

const KEY = 'ibp.scenarios';
const MOST = 20;

function read(): SavedScenario[] {
  try {
    const kept: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(kept) ? (kept as SavedScenario[]).filter((s) => s?.id && s.scenario && s.current && s.kept) : [];
  } catch {
    return [];                  // storage blocked or not readable
  }
}

/** The kept scenarios of this browser, the newest first. */
export function useSavedScenarios() {
  const [saved, setSaved] = useState<SavedScenario[]>([]);
  useEffect(() => setSaved(read()), []);

  const write = useCallback((next: SavedScenario[]) => {
    setSaved(next);
    try {
      window.localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // storage blocked: the list lasts until the page is reloaded
    }
  }, []);

  return {
    saved,
    /** one with the same name is replaced */
    add: (scenario: Omit<SavedScenario, 'id' | 'savedAt'>) => write([
      { ...scenario, id: `${Date.now()}`, savedAt: new Date().toISOString() },
      ...read().filter((s) => s.name !== scenario.name),
    ].slice(0, MOST)),
    remove: (id: string) => write(read().filter((s) => s.id !== id)),
  };
}
