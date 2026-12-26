import type { ReactNode } from 'react';

/** One question of a scenario; `onReset` puts it back to the current plan. */
export function Lever({ title, changed, onReset, children }: { title: string; changed: boolean; onReset: () => void; children: ReactNode }) {
  return (
    <section aria-label={title} className="px-5 py-4">
      <div className="mb-3 flex h-5 items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          {title}
          {changed && <span className="h-2 w-2 rounded-full bg-ube-600" title="Changed" />}
        </h3>
        {changed && <button type="button" className="text-xs font-medium text-ube-600 hover:underline" onClick={onReset}>Undo</button>}
      </div>
      {children}
    </section>
  );
}
