import { useEffect, useState } from 'react';

/** What was said about an issue. */
export interface Discussed {
  done: boolean;
  note: string;
}
type Log = Record<string, Discussed>;

const KEY = 'ibp.decisions';
const EMPTY: Discussed = { done: false, note: '' };

function read(planId: number): Log {
  try {
    const kept = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as { planId: number; log: Log } | null;
    return kept?.planId === planId ? kept.log : {};
  } catch {
    return {};                    // storage blocked or not readable
  }
}

/** Notes and check marks of a meeting, kept in this browser for as long as the plan is the current one. */
export function useDecisionLog(planId: number | null) {
  const [log, setLog] = useState<Log>({});
  useEffect(() => { if (planId !== null) setLog(read(planId)); }, [planId]);
  return {
    about: (issue: string): Discussed => log[issue] ?? EMPTY,
    write(issue: string, changed: Partial<Discussed>) {
      const next = { ...log, [issue]: { ...(log[issue] ?? EMPTY), ...changed } };
      setLog(next);
      try {
        window.localStorage.setItem(KEY, JSON.stringify({ planId, log: next }));
      } catch {
        // storage blocked: the notes last until the page is reloaded
      }
    },
  };
}

export type DecisionLog = ReturnType<typeof useDecisionLog>;
