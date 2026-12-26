import { formatRounded, formatShortDay, plural } from '@/lib/format';

import { dispOf, gradeColor, gradeInk } from '../grades';
import { campaignTons } from '../gantt/timeline';
import { campaignStarts, conflictDaysOf } from '../manualPlan';
import type { PlanSession } from '../PlanSession';
import type { ShowHover } from './charts';
import type { Focus, RunDrag } from './useFocus';

/** The runs of the plan as blocks: drag one to move it, its right edge to change its length. */
export function RunLane({ session, focus, runs: { drag, begin }, dayW, height, only, fade = false, onHover, onLeave }: {
  session: PlanSession;
  focus: Focus;
  runs: RunDrag;
  dayW: number;
  height: number;
  /** only the runs of this group: the lane of one product */
  only?: string;
  /** runs of other products step back */
  fade?: boolean;
  onHover: ShowHover;
  onLeave: () => void;
}) {
  const { plan, grades } = session;
  const { draft, result } = plan!;
  const starts = campaignStarts(draft);
  const tons = campaignTons(draft, result);
  const broken = conflictDaysOf(result);
  const mine = draft.campaigns.map((c, i) => ({ ...c, i })).filter((c) => !only || c.grade === only);
  return (
    <div className="relative" style={{ height, width: result.days.length * dayW }}>
      {mine.map(({ grade, days, i }) => {
        const held = drag?.kind === 'move' && drag.index === i;
        const on = focus.campaign === i;
        const width = days * dayW - 2;
        const name = dispOf(grade, grades);
        const period = `${formatShortDay(result.days[starts[i]].iso)} to ${formatShortDay(result.days[starts[i] + days - 1].iso)}`;
        const breaks = Array.from({ length: days }, (_, d) => starts[i] + d).some((d) => broken.has(d));
        return (
          <div
            key={i}
            role="button"
            tabIndex={0}
            aria-pressed={on}
            aria-label={`${name}, ${period}, ${plural(days, 'day')}${breaks ? ', breaks a plant rule' : ''}`}
            className={`run ${on ? 'is-on' : ''} ${held ? 'is-held' : ''} ${breaks ? 'is-broken' : ''}`}
            style={{
              left: starts[i] * dayW + 1, width, background: gradeColor(grade), color: gradeInk(grade),
              transform: held ? `translateX(${drag.offset}px)` : undefined,
              opacity: fade && grade !== focus.group ? 0.38 : 1,
            }}
            onKeyDown={(event) => focus.onKey(event, i)}
            onPointerDown={(event) => { onLeave(); begin(event, 'move', i); }}
            onPointerMove={(event) => {
              if (drag) return;
              onHover(event, (
                <>
                  <div className="font-semibold text-slate-900">{name}, {plural(days, 'day')}</div>
                  <div>{period}, {formatRounded(tons[i])} t</div>
                  <div className="text-slate-500">Drag to move, or click for its orders and stock</div>
                </>
              ));
            }}
            onPointerLeave={onLeave}
          >
            {width >= 18 && (
              <span className="pointer-events-none flex h-full flex-col justify-center px-1.5 leading-4">
                {!only && width >= 46 && <span className="truncate text-[13px] font-semibold">{name}</span>}
                <span className={`truncate text-xs tabular-nums ${only ? 'font-semibold' : ''}`}>{days}{width >= 30 ? ' d' : ''}{width >= 92 && (only || height >= 40) ? `, ${formatRounded(tons[i])} t` : ''}</span>
              </span>
            )}
          </div>
        );
      })}
      {!(drag?.kind === 'move') && mine.filter(({ i }) => i < draft.campaigns.length - 1).map(({ days, i, grade }) => (
        <div
          key={i}
          className={`run-edge ${focus.campaign === i ? 'is-on' : ''}`}
          style={{ left: (starts[i] + days) * dayW }}
          title={`Drag to make ${dispOf(grade, grades)} longer or shorter`}
          onPointerDown={(event) => { onLeave(); begin(event, 'resize', i); }}
        />
      ))}
    </div>
  );
}
