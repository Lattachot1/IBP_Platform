import type { ReactNode } from 'react';

/** Why there are no prices, with another try: they are worked out in the background after the backend starts. */
export function PriceProblem({ error, onRetry, children }: { error: string; onRetry: () => void; children?: ReactNode }) {
  return (
    <div role="alert" className="card flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-sm text-slate-700">
      <span>{children ?? 'No prices yet'}: {error}</span>
      <button type="button" className="btn btn-sm" onClick={onRetry}>Try again</button>
    </div>
  );
}
