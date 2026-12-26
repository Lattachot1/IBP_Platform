import type { ReactNode } from 'react';

import { formatShortDay, plural } from '@/lib/format';

import { cleaningAt, type Draft, type Pair } from '../manualPlan';
import type { OptimizeResult, PairStatus } from '../types';
import { agesOf, pairStatus, runsOf } from './timeline';
import type { BeginDrag, Drag } from './useGanttDrag';

const NAME: Record<PairStatus, string> = { prod: 'Running', clean: 'Cleaning', idle: 'Standby', stop: 'Stopped' };

/** What one reactor pair does. A cleaning can be dragged. */
export function ReactorLane({ pair, result, draft, dayW, firstAge, cleaningDays, maxAge, byHand, drag, begin, onHover, onLeave }: {
  pair: Pair;
  result: OptimizeResult;
  draft: Draft;
  dayW: number;
  firstAge: number;
  cleaningDays: number;
  maxAge: number | null;
  /** the planner places the cleanings: show them where the draft has them */
  byHand: boolean;
  drag: Drag | null;
  begin: BeginDrag;
  onHover: (event: { clientX: number; clientY: number }, content: ReactNode) => void;
  onLeave: () => void;
}) {
  const planned = pairStatus(result, pair);
  const status = byHand
    ? planned.map((today, day) => (cleaningAt(draft, pair, day) >= 0 ? 'clean' : today === 'clean' ? 'idle' : today))
    : planned;
  const ages = agesOf(planned, firstAge, cleaningDays);
  const dragged = drag?.kind === 'clean' ? draft.cleanings[drag.index] : null;

  return (
    <div className="relative h-7 touch-none select-none">
      {runsOf(status).map(({ value, from, days }) => {
        const width = days * dayW;
        const last = from + days - 1;
        const cleaning = value === 'clean' ? cleaningAt(draft, pair, from) : -1;
        const label = value === 'prod'
          ? width >= 116 ? `Age ${ages[from]} to ${ages[last + 1]}` : width >= 52 ? `${ages[from]} to ${ages[last + 1]}` : ''
          : width >= 58 ? NAME[value] : '';
        return (
          <div
            key={`${value}-${from}`}
            className={`gantt-run is-${value} ${cleaning >= 0 ? 'cursor-grab active:cursor-grabbing' : ''}`}
            style={{ left: from * dayW + 1, width: Math.max(2, width - 2) }}
            onPointerDown={cleaning >= 0 ? (event) => {
              onLeave();
              begin(event, 'clean', cleaning);
            } : undefined}
            onPointerMove={(event) => {
              if (drag) return;
              onHover(event, (
                <>
                  <div className="font-semibold text-slate-900">{pair}: {NAME[value].toLowerCase()}, {plural(days, 'day')}</div>
                  <div>{formatShortDay(result.days[from].iso)} to {formatShortDay(result.days[last].iso)}</div>
                  {value === 'prod' && <div>Production days since the last cleaning: {ages[from]} to {ages[last + 1]}{maxAge ? ` of at most ${maxAge}` : ''}</div>}
                  {cleaning >= 0 && <div className="text-slate-500">{byHand ? 'Drag it to other days' : 'Drag it: it goes to the nearest days the rules allow'}</div>}
                </>
              ));
            }}
            onPointerLeave={onLeave}
          >
            {label && <span className="truncate px-1.5">{label}</span>}
          </div>
        );
      })}
      {dragged?.pair === pair && (
        <div
          className="pointer-events-none absolute inset-y-0.5 z-10 rounded border-2 border-dashed border-slate-900"
          style={{ left: dragged.start * dayW + (drag?.offset ?? 0), width: cleaningDays * dayW }}
        />
      )}
    </div>
  );
}
