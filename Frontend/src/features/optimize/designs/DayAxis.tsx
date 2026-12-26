import { cleaningsOf } from '@/features/plans/schedule';
import { formatMonth, formatShortDay } from '@/lib/format';

import { PAIRS } from '../manualPlan';
import type { OptimizeResult } from '../types';
import type { Axis, ShowHover } from './charts';

/** Months and days over the runs. */
export function DayAxis({ result, axis: { gutter, dayW }, day }: { result: OptimizeResult; axis: Axis; day: number | null }) {
  const months = result.days.flatMap((d, i) => (i === 0 || d.iso.endsWith('-01') ? [{ iso: d.iso, from: i }] : []));
  // every day where it fits, else the Mondays
  const every = dayW >= 20;
  return (
    <div className="relative h-10 text-xs text-slate-600" style={{ marginLeft: gutter, width: result.days.length * dayW }}>
      {months.map((m) => <span key={m.iso} className="absolute top-0 whitespace-nowrap font-semibold text-slate-900" style={{ left: m.from * dayW + 1 }}>{formatMonth(m.iso)}</span>)}
      {result.days.map((d, i) => {
        const monday = new Date(`${d.iso}T00:00:00Z`).getUTCDay() === 1;
        if (!every && !monday && i !== day) return null;
        return (
          <span
            key={d.iso}
            className={`absolute bottom-1 -translate-x-1/2 rounded px-1 tabular-nums leading-4 ${i === day ? 'z-10 bg-slate-900 text-white' : d.wknd ? 'text-slate-400' : ''}`}
            style={{ left: (i + 0.5) * dayW }}
          >
            {Number(d.iso.slice(8))}
          </span>
        );
      })}
    </div>
  );
}

/** When each reactor pair is cleaned; between the cleanings it runs or stands by. */
export function CleaningLanes({ result, axis: { gutter, dayW }, onHover, onLeave }: { result: OptimizeResult; axis: Axis; onHover: ShowHover; onLeave: () => void }) {
  return (
    <div className="space-y-1">
      {PAIRS.map((pair, p) => (
        <div key={pair} className="flex h-3.5 items-center">
          <span className="sticky left-0 z-10 shrink-0 bg-white text-[11px] leading-[14px] text-slate-600" style={{ width: gutter }}>{pair}</span>
          <div className="relative h-2.5 rounded-full bg-slate-100" style={{ width: result.days.length * dayW }}>
            {cleaningsOf(result, p === 0 ? 'p1' : 'p2').map((span) => {
              const text = `${pair}: cleaning, ${formatShortDay(result.days[span.start].iso)} to ${formatShortDay(result.days[span.start + span.days - 1].iso)}`;
              return (
                <div key={span.start} role="img" aria-label={text} className="cleaning absolute inset-y-0 rounded-full" style={{ left: span.start * dayW, width: span.days * dayW }}
                  onPointerMove={(event) => onHover(event, text)} onPointerLeave={onLeave} />
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
