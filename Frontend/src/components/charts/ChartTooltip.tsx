import type { ReactNode } from 'react';

export interface TooltipLine {
  label: string;
  value: ReactNode;
  color?: string;
  dashed?: boolean;
}

/** The box beside the pointer on a chart: what each mark there stands for. */
export function ChartTooltip({ title, lines, note }: { title: string; lines: TooltipLine[]; note?: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs leading-5 text-slate-700 shadow-lg">
      <div className="font-semibold text-slate-900">{title}</div>
      {lines.map((line) => (
        <div key={line.label} className="flex items-center justify-between gap-5">
          <span className="inline-flex items-center gap-1.5">
            {line.color && <i className={`w-3.5 border-t-2 ${line.dashed ? 'border-dashed' : ''}`} style={{ borderColor: line.color }} aria-hidden="true" />}
            {line.label}
          </span>
          <span className="font-medium tabular-nums text-slate-900">{line.value}</span>
        </div>
      ))}
      {note && <div className="text-slate-500">{note}</div>}
    </div>
  );
}
