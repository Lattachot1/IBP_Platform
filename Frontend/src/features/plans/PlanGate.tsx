import Link from 'next/link';
import type { ReactNode } from 'react';

import { useCurrentPlan } from './CurrentPlan';

/** Pages that work from the current plan: says why there is none, and how to get one. */
export function PlanGate({ children }: { children: ReactNode }) {
  const { current, reload } = useCurrentPlan();
  if (current.status === 'ready') return <>{children}</>;
  if (current.status === 'loading') return <p className="card px-5 py-4 text-sm text-slate-600">Loading the plan</p>;
  if (current.status === 'offline') {
    return (
      <div role="alert" className="card flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-sm text-rose-700">
        The plan could not be loaded: {current.error}
        <button type="button" className="btn btn-sm" onClick={() => void reload()}>Try again</button>
      </div>
    );
  }
  return (
    <div className="card px-5 py-6 text-sm text-slate-700">
      <h2 className="panel-title">{current.status === 'none' ? 'There is no plan yet' : 'The current plan cannot be opened'}</h2>
      <p className="mt-1 max-w-2xl leading-6">
        {current.status === 'none'
          ? 'This page works from the current production plan. Make one and save it as the current plan: that takes about a minute.'
          : current.problem}
      </p>
      <Link href="/optimize" className="btn btn-primary mt-4">Go to the production plan</Link>
    </div>
  );
}
