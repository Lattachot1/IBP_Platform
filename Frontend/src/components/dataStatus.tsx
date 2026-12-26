'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { getJson } from '@/lib/apiClient';
import { formatDay } from '@/lib/format';
import { STALE_STOCK_DAYS, daysSince } from '@/lib/stockAge';

/** `planning_data` of GET /api/health: what the planning data was filled with. */
export interface PlanningDataSource {
  source: 'database' | 'client_files' | 'sample';
  snapshot_date?: string | null;
  /** the client files are there but could not be read */
  error?: string;
}

interface Health {
  planning_data?: PlanningDataSource;
}

export type DataStatus = { state: 'connecting' } | { state: 'offline' } | { state: 'online'; data?: PlanningDataSource };

interface DataStatusContext {
  status: DataStatus;
  /** ask the backend again, after an import */
  refresh: () => void;
}

const Context = createContext<DataStatusContext>({ status: { state: 'connecting' }, refresh: () => undefined });

/** One health check for the whole app, shared by the sidebar and every page. */
export function DataStatusProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<DataStatus>({ state: 'connecting' });
  const latest = useRef(0);

  const refresh = useCallback(() => {
    const call = ++latest.current;
    getJson<Health>('/api/health')
      .then((health) => {
        if (call === latest.current) setStatus({ state: 'online', data: health.planning_data });
      })
      .catch(() => {
        if (call === latest.current) setStatus({ state: 'offline' });
      });
  }, []);

  useEffect(() => {
    refresh();
    return () => {
      latest.current += 1;
    };
  }, [refresh]);

  const value = useMemo(() => ({ status, refresh }), [status, refresh]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const useDataStatus = () => useContext(Context);

/** Short text for the sidebar. */
export function describeStatus(status: DataStatus): { tone: 'ok' | 'warn' | 'off'; text: string } {
  if (status.state === 'connecting') return { tone: 'off', text: 'Connecting…' };
  if (status.state === 'offline') return { tone: 'warn', text: 'Backend offline' };
  const data = status.data;
  if (data?.source === 'client_files') {
    if (!data.snapshot_date) return { tone: 'ok', text: 'Client files' };
    const age = daysSince(data.snapshot_date);
    const text = `Client files, stock of ${formatDay(data.snapshot_date)}`;
    return age > STALE_STOCK_DAYS ? { tone: 'warn', text: `${text} (${age} days old)` } : { tone: 'ok', text };
  }
  if (data?.source === 'database') return { tone: 'ok', text: 'Database' };
  if (data?.source === 'sample') return { tone: 'warn', text: 'Sample data' };
  return { tone: 'ok', text: 'Backend online' };
}
