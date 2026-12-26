import { Children, type ReactNode } from 'react';

interface TileProps {
  label: string;
  value: ReactNode;
  /** small text behind the value */
  unit?: ReactNode;
  /** one line under the value */
  detail?: ReactNode;
  /** a change, or a chart */
  children?: ReactNode;
  /** what the figure counts */
  hint?: string;
  tone?: 'plain' | 'bad';
}

/** One figure with its name. */
export function Tile({ label, value, unit, detail, children, hint, tone = 'plain' }: TileProps) {
  return (
    <div className="card min-w-0 px-4 py-3.5" title={hint}>
      <div className="text-[13px] text-slate-600">{label}</div>
      <div className={`mt-1 text-2xl font-semibold leading-8 tracking-tight ${tone === 'bad' ? 'text-rose-700' : 'text-slate-900'}`}>
        {value}
        {unit && <span className="ml-1 text-sm font-medium tracking-normal text-slate-600">{unit}</span>}
      </div>
      {detail && <div className="mt-0.5 text-xs leading-5 text-slate-600">{detail}</div>}
      {children}
    </div>
  );
}

/** Rows without a lonely tile at the end, by the number of tiles. */
const COLUMNS: Record<number, string> = {
  5: 'max-sm:[&>:last-child]:col-span-2 sm:grid-cols-3 xl:grid-cols-5',
  6: 'sm:grid-cols-3 xl:grid-cols-6',
};

/** A row of tiles, two side by side on a phone. */
export function Tiles({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section aria-label={label} className={`grid grid-cols-2 gap-3 ${COLUMNS[Children.toArray(children).length] ?? 'lg:grid-cols-4'}`}>
      {children}
    </section>
  );
}
