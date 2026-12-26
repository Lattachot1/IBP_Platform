import { HoverCard, useHover } from '@/components/ui/HoverCard';
import { dispOf, gradeColor, gradeInk } from '@/features/optimize/grades';
import type { GradeMeta, OptimizeResult } from '@/features/optimize/types';
import { addDays } from '@/lib/dates';
import { formatMonth, formatRounded, formatShortDay, plural } from '@/lib/format';

import { cleaningsOf, lostDays, runsOf, type Span } from './schedule';

const place = ({ start, days }: Span) => ({ gridColumn: `${start + 1} / span ${days}` });
const grid = (days: number) => ({ gridTemplateColumns: `repeat(${days}, minmax(0, 1fr))` });

/** The dates above strips of the same plan period: a mark every Monday, the month where it starts. */
export function StripAxis({ result }: { result: OptimizeResult }) {
  return (
    <div className="grid h-8 items-end text-[11px] leading-4 text-slate-600" style={grid(result.days.length)} aria-hidden="true">
      {result.days.map((day, i) => {
        const month = i === 0 || day.iso.endsWith('-01');
        const monday = new Date(`${day.iso}T00:00:00Z`).getUTCDay() === 1;
        if (!month && !monday) return null;
        return (
          <span key={day.iso} style={{ gridColumn: i + 1 }} className="w-0 whitespace-nowrap border-l border-slate-300 pl-1">
            {month && <span className="block font-semibold text-slate-800">{formatMonth(day.iso)}</span>}
            {monday ? Number(day.iso.slice(8)) : '\u00a0'}
          </span>
        );
      })}
    </div>
  );
}

/** What the marks on the strips of these plans mean. */
export const stripNote = (results: OptimizeResult[]) =>
  `Grey bars are reactor cleanings.${results.some((result) => lostDays(result).length > 0) ? ' Hatched days have less output than usual: a stop, or too little butadiene.' : ''}`;

/** The campaigns of a plan on one line and the reactor cleanings under it, to scale. */
export function CampaignStrip({ result, grades }: { result: OptimizeResult; grades?: GradeMeta[] }) {
  const { hover, show, hide } = useHover();
  const days = result.days.length;
  const period = ({ start, days: length }: Span) =>
    `${formatShortDay(addDays(result.start_date, start))} to ${formatShortDay(addDays(result.start_date, start + length - 1))}`;
  const lost = lostDays(result);
  return (
    <div onPointerLeave={hide}>
      <div className="relative">
        <div className="grid gap-px" style={grid(days)}>
          {runsOf(result).map((run) => (
            <span
              key={run.start}
              style={{ ...place(run), background: gradeColor(run.grade), color: gradeInk(run.grade) }}
              className="flex h-8 min-w-0 items-center overflow-hidden rounded px-1.5 text-[11px] font-medium"
              onPointerMove={(event) => show(event, (
                <>
                  <span className="block font-semibold text-slate-900">{dispOf(run.grade, grades)}</span>
                  <span className="block">{period(run)}, {plural(run.days, 'day')}</span>
                  <span className="block">{formatRounded(run.tons)} t</span>
                </>
              ))}
            >
              {run.days / days > 0.045 && <span className="truncate">{dispOf(run.grade, grades)}</span>}
            </span>
          ))}
        </div>
        {lost.length > 0 && (
          <div className="pointer-events-none absolute inset-0 grid" style={grid(days)} aria-hidden="true">
            {lost.map((span) => <span key={span.start} style={place(span)} className="strip-lost" />)}
          </div>
        )}
      </div>
      {(['p1', 'p2'] as const).map((pair, i) => {
        const cleanings = cleaningsOf(result, pair);
        if (!cleanings.length) return null;
        return (
          <div key={pair} className="mt-0.5 grid" style={grid(days)}>
            {cleanings.map((span) => (
              <span
                key={span.start}
                style={place(span)}
                className="h-1.5 rounded-sm bg-slate-400"
                onPointerMove={(event) => show(event, `${i === 0 ? 'RX1-2' : 'RX3-4'} is cleaned, ${period(span)}`)}
              />
            ))}
          </div>
        );
      })}
      <HoverCard hover={hover} />
    </div>
  );
}
