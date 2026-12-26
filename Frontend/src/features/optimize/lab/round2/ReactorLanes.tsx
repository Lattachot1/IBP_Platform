import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Lock } from 'lucide-react';

import { HoverCard } from '@/components/ui/HoverCard';
import { plural } from '@/lib/format';

import { reactorDays, type ReactorDay } from '../../designs/board';
import type { Axis, ShowHover } from '../../designs/charts';
import { beforeOf } from '../../designs/parts';
import { useBoardDrag } from '../../designs/useBoardDrag';
import { DragImpact } from '../../gantt/DragImpact';
import { dispOf } from '../../grades';
import { CLEAN_DAYS, PAIRS, campaignAt, type Pair } from '../../manualPlan';
import type { PlanSession } from '../../PlanSession';
import { cleaningsOf, isFixed } from '../facts';
import type { Pick } from '../pick';
import { dates } from '../words';

export const LANE_H = 42;
const FLOOR = LANE_H - 6;

/** Days of work since the last cleaning, as a line that rises to the limit. */
function Work({ days, dayW, limit }: { days: ReactorDay[]; dayW: number; limit: number }) {
  const y = (used: number) => FLOOR - (used / limit) * (FLOOR - 7);
  const parts: { from: number; days: ReactorDay[] }[] = [];
  days.forEach((d, i) => {
    if (d.status === 'clean') return;
    const last = parts[parts.length - 1];
    if (last && last.from + last.days.length === i) last.days.push(d);
    else parts.push({ from: i, days: [d] });
  });
  return (
    <svg width={days.length * dayW} height={LANE_H} className="pointer-events-none absolute inset-0" aria-hidden="true">
      <line x1={0} x2={days.length * dayW} y1={y(limit)} y2={y(limit)} stroke="#94a3b8" strokeDasharray="5 4" />
      <line x1={0} x2={days.length * dayW} y1={FLOOR} y2={FLOOR} stroke="#cbd5e1" />
      {parts.map((part) => {
        const x = part.from * dayW;
        const right = (part.from + part.days.length) * dayW;
        const end = part.days[part.days.length - 1].to;
        const line = `M${x} ${y(part.days[0].from)}${part.days.map((d, i) => `L${((part.from + i + 1) * dayW).toFixed(1)} ${y(d.to).toFixed(1)}`).join('')}`;
        const text = end === 0 ? 'stands by' : part.days.length * dayW > 130 ? `${plural(end, 'day')} of work` : `${end} d`;
        return (
          <g key={part.from}>
            <path d={`${line}V${FLOOR}H${x}Z`} fill="#64748b" opacity={0.14} />
            <path d={line} fill="none" stroke="#475569" strokeWidth={2} strokeLinejoin="round" />
            {right - x > 28 && <text x={right - 5} y={y(end) < 20 ? y(end) + 14 : y(end) - 4} textAnchor="end" fontSize={11.5} fontWeight={600} fill="#0f172a" stroke="#ffffff" strokeWidth={3} strokeLinejoin="round" paintOrder="stroke">{text}</text>}
          </g>
        );
      })}
    </svg>
  );
}

/** Why a cleaning stays where it is, from the first try to move it. */
export function whyFixed(session: PlanSession, pair: Pair, from: number): string {
  const { draft } = session.plan!;
  const run = draft.campaigns[campaignAt(draft, from - 1)];
  return `${pair} is always cleaned as soon as the VCR products end. Make ${dispOf(run.grade, session.grades)} longer or shorter, and the cleaning moves with it.`;
}

/** When each reactor pair works, for how many days, and when it is cleaned. Drag a cleaning to move it; one that is fixed says why. */
export function ReactorLanes({ session, pick, axis: { gutter, dayW }, day, onHover, onLeave }: {
  session: PlanSession; pick: Pick; axis: Axis; day: number; onHover: ShowHover; onLeave: () => void;
}) {
  const { plan, rules, origin, editor, grades } = session;
  const { draft, result } = plan!;
  const [stuck, setStuck] = useState<{ x: number; y: number; dx: number; pair: Pair; from: number } | null>(null);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  const cleanings = cleaningsOf({ result, origin, rules });
  const limit = rules?.max_age_days ?? 60;
  const nthOf = (pair: Pair, from: number) => cleanings.filter((c) => c.pair === pair && c.from < from).length;
  const { drag, begin } = useBoardDrag({
    draft, dayW, editor, rowAt: (grade) => grade, onStart: onLeave, onDrop: () => {},
    onClick: (grip) => { const c = draft.cleanings[grip.index]; pick.selectCleaning(c.pair, nthOf(c.pair, c.start)); },
  });

  /** a cleaning that cannot move gives a little, and says why */
  function hold(event: ReactPointerEvent<HTMLElement>, pair: Pair, from: number) {
    if (event.button !== 0) return;
    event.preventDefault();
    const [x0, y0] = [event.clientX, event.clientY];
    onLeave();
    const onMove = (e: PointerEvent) => {
      const dx = e.clientX - x0;
      if (Math.hypot(dx, e.clientY - y0) > 4) setStuck({ x: e.clientX, y: e.clientY, dx: Math.max(-7, Math.min(7, dx / 6)), pair, from });
    };
    const onUp = () => { finish(); pick.selectCleaning(pair, nthOf(pair, from)); };
    function finish() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', finish);
      stop.current = null;
      setStuck(null);
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', finish);
    stop.current = finish;
  }

  return (
    <div>
      {PAIRS.map((pair, p) => {
        const days = reactorDays(result, pair, (p ? origin?.request.initial.rx34_age : origin?.request.initial.rx12_age) ?? 0, rules?.cleaning_days ?? CLEAN_DAYS);
        const at = days[day];
        const held = drag?.kind === 'clean' && drag.draft.cleanings[drag.index].pair === pair ? drag : null;
        const blocks = held
          ? held.draft.cleanings.flatMap((c, i) => (c.pair === pair ? [{ pair, from: c.start, to: Math.min(result.days.length, c.start + (rules?.cleaning_days ?? CLEAN_DAYS)) - 1, after: 0, held: i === held.index }] : []))
          : cleanings.filter((c) => c.pair === pair).map((c) => ({ ...c, held: false }));
        return (
          <div key={pair} className="relative flex border-t border-slate-200" style={{ height: LANE_H }}>
            <div className="sticky left-0 z-20 flex shrink-0 flex-col justify-center bg-white leading-4" style={{ width: gutter }}>
              <span className="text-xs font-semibold text-slate-900">{pair}</span>
              <span className="text-[11px] tabular-nums text-slate-600">{at.status === 'clean' ? 'cleaning' : `${at.to} of ${limit}${gutter > 100 ? ' days of work' : ' d'}`}</span>
            </div>
            <div className="relative" style={{ width: result.days.length * dayW }}>
              <Work days={days} dayW={dayW} limit={limit} />
              {blocks.map((c) => {
                const fixed = !c.held && isFixed(c, result, rules);
                const width = (c.to - c.from + 1) * dayW - 2;
                const index = draft.cleanings.findIndex((d) => d.pair === pair && d.start === c.from);
                const on = pick.cleaning?.pair === pair && pick.cleaning.nth === nthOf(pair, c.from);
                const shaken = stuck?.pair === pair && stuck.from === c.from ? stuck.dx : 0;
                const text = `Cleaning of ${pair}, ${dates(result, c.from, c.to)}${c.after ? `, after ${plural(c.after, 'day')} of work` : ''}`;
                return (
                  <div
                    key={`${pair}${c.from}`}
                    role="button"
                    tabIndex={0}
                    aria-pressed={on}
                    aria-label={text}
                    className={`cleaning-block flex items-center justify-center gap-1 ${on ? 'is-on' : ''} ${fixed ? 'is-fixed' : ''} ${c.held ? 'z-30 shadow-lg' : ''}`}
                    style={{ left: c.from * dayW + 1, width, top: 4, bottom: 5, transform: c.held ? `translateX(${held!.offset}px)` : shaken ? `translateX(${shaken}px)` : undefined }}
                    onPointerDown={(event) => { if (fixed || index < 0) hold(event, pair, c.from); else begin(event, { kind: 'clean', index }); }}
                    onPointerMove={(event) => {
                      if (drag || stuck) return;
                      onHover(event, <><div className="font-semibold text-slate-900">{text}</div><div className="text-slate-600">{fixed ? 'Fixed: it follows the VCR products. Click for more' : 'Drag to move it, click for more'}</div></>);
                    }}
                    onPointerLeave={onLeave}
                    onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); pick.selectCleaning(pair, nthOf(pair, c.from)); } }}
                  >
                    {width >= 54 && <span className="pointer-events-none flex items-center gap-1 truncate rounded bg-white/90 px-1 text-[11px] font-semibold leading-4 text-slate-900">Cleaning{fixed && width >= 74 && <Lock className="h-3 w-3" aria-hidden="true" />}</span>}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
      <HoverCard above hover={stuck ? {
        x: stuck.x, y: stuck.y, content: <><div className="font-semibold text-slate-900">This cleaning cannot be moved by itself</div><div>{whyFixed(session, stuck.pair, stuck.from)}</div></>,
      } : drag ? {
        x: drag.x, y: drag.y, content: <DragImpact drag={drag} draft={drag.draft} result={result} before={beforeOf(session)} start={plan!.steps[plan!.at].result} economics={null} grades={grades} />,
      } : null} />
    </div>
  );
}
