'use client';

import { useEffect, type ReactNode } from 'react';

import { useDataStatus } from './dataStatus';

interface PageShellProps {
  title: string;
  description?: ReactNode;
  /** right side of the title row */
  actions?: ReactNode;
  /** the page shows planning data: say so when that is only the sample set */
  usesPlanningData?: boolean;
  children: ReactNode;
}

/** Title row and content of a page, at one width (AppShell draws the navigation). */
export function PageShell({ title, description, actions, usesPlanningData, children }: PageShellProps) {
  const { status } = useDataStatus();
  const data = status.state === 'online' ? status.data : undefined;

  useEffect(() => {
    document.title = `${title} | UBE IBP Platform`;
  }, [title]);

  return (
    <div className="mx-auto max-w-[1480px] px-4 pb-14 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 pb-5 pt-6">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">{title}</h1>
          {description && <div className="mt-1 max-w-3xl text-sm text-slate-600">{description}</div>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2 print:hidden">{actions}</div>}
      </div>
      {usesPlanningData && data?.source === 'sample' && (
        <div role="note" className="mb-5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
          <strong className="font-semibold">Sample data: the quantities on this page are made up.</strong>{' '}
          {data.error
            ? `The client files in DemandModel/ could not be read: ${data.error}`
            : 'To plan on real stock and orders, put the client files in DemandModel/ and import them on the Planning data page.'}
        </div>
      )}
      {children}
    </div>
  );
}
