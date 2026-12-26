import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { describeStatus, type DataStatus, type PlanningDataSource } from './dataStatus';

const online = (data?: PlanningDataSource): DataStatus => ({ state: 'online', data });

describe('describeStatus', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-14T09:00:00'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('names the source of the planning data', () => {
    expect(describeStatus(online({ source: 'client_files', snapshot_date: '2026-12-09' })))
      .toEqual({ tone: 'ok', text: 'Client files, stock of 9 Dec 2026' });
    expect(describeStatus(online({ source: 'database' }))).toEqual({ tone: 'ok', text: 'Database' });
  });

  it('says when the stock is more than a week old', () => {
    vi.setSystemTime(new Date('2026-12-17T09:00:00'));
    expect(describeStatus(online({ source: 'client_files', snapshot_date: '2026-12-09' })))
      .toEqual({ tone: 'warn', text: 'Client files, stock of 9 Dec 2026 (8 days old)' });
  });

  it('warns about made-up data and a backend that does not answer', () => {
    expect(describeStatus(online({ source: 'sample' }))).toEqual({ tone: 'warn', text: 'Sample data' });
    expect(describeStatus({ state: 'offline' })).toEqual({ tone: 'warn', text: 'Backend offline' });
  });

  it('works with a backend that does not report a source', () => {
    expect(describeStatus(online())).toEqual({ tone: 'ok', text: 'Backend online' });
  });
});
