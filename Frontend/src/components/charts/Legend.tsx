import type { ReactNode } from 'react';

export interface LegendEntry {
  label: ReactNode;
  color: string;
  mark?: 'line' | 'dashed' | 'box' | 'band';
}

/** Names the marks of a chart, above it. */
export function Legend({ entries }: { entries: LegendEntry[] }) {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-600">
      {entries.map((entry, i) => (
        <span key={i} className="inline-flex items-center gap-1.5">
          {entry.mark === 'box' || entry.mark === 'band'
            ? <i className={entry.mark === 'band' ? 'h-2.5 w-5 rounded-[3px]' : 'h-2.5 w-2.5 rounded-[3px]'} style={{ background: entry.color, opacity: entry.mark === 'band' ? 0.18 : 1 }} aria-hidden="true" />
            : <i className={`w-5 border-t-2 ${entry.mark === 'dashed' ? 'border-dashed' : ''}`} style={{ borderColor: entry.color }} aria-hidden="true" />}
          {entry.label}
        </span>
      ))}
    </div>
  );
}
