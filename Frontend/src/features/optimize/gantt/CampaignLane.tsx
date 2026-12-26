import { type KeyboardEvent, type ReactNode } from 'react';

import { formatRounded, formatShortDay, plural } from '@/lib/format';

import { dispOf, gradeColor, gradeInk } from '../grades';
import { campaignStarts, type Draft } from '../manualPlan';
import type { GradeMeta, OptimizeResult } from '../types';
import { campaignTons } from './timeline';
import type { BeginDrag, Drag } from './useGanttDrag';

/** px between two campaigns, as in every stacked chart */
const GAP = 1;

interface LaneProps {
  draft: Draft;
  result: OptimizeResult;
  dayW: number;
  grades: GradeMeta[];
  /** days that break a rule */
  conflictDays: Set<number>;
  selected: number | null;
  /** only this group in full color */
  highlight: string | null;
  drag: Drag | null;
  begin: BeginDrag;
  onKey: (event: KeyboardEvent<HTMLElement>, index: number) => void;
  onFocus: (index: number) => void;
  onHover: (event: { clientX: number; clientY: number }, content: ReactNode) => void;
  onLeave: () => void;
}

/** The outline of a campaign: a slanted edge where the changeover day is shared with its neighbour. */
export function campaignShape(width: number, dayW: number, slantLeft: boolean, slantRight: boolean): string {
  const left = slantLeft ? [dayW + GAP, GAP] : [0, 0];
  const right = slantRight ? [width + dayW - GAP, width - GAP] : [width, width];
  return `polygon(${left[0]}px 0, ${right[0]}px 0, ${right[1]}px 100%, ${left[1]}px 100%)`;
}

/** The campaigns of the plan. Drag a bar to move it, its right edge to change its length. */
export function CampaignLane({ draft, result, dayW, grades, conflictDays, selected, highlight, drag, begin, onKey, onFocus, onHover, onLeave }: LaneProps) {
  const starts = campaignStarts(draft);
  const tons = campaignTons(draft, result);
  const { campaigns } = draft;

  return (
    <div className="relative h-[52px] touch-none select-none">
      {campaigns.map((campaign, i) => {
        const slantLeft = i > 0 && campaigns[i - 1].grade !== campaign.grade;
        const slantRight = i < campaigns.length - 1 && campaigns[i + 1].grade !== campaign.grade;
        const width = campaign.days * dayW;
        const dragged = drag?.kind === 'move' && drag.index === i;
        const last = result.days[starts[i] + campaign.days - 1];
        const name = dispOf(campaign.grade, grades);
        const period = `${formatShortDay(result.days[starts[i]].iso)} to ${formatShortDay(last.iso)}`;
        const room = width - (slantLeft ? dayW * 0.6 : 0) - 8;
        const broken = conflictDays.size > 0 && Array.from({ length: campaign.days }, (_, d) => starts[i] + d).some((d) => conflictDays.has(d));
        return (
          <div
            key={i}
            role="button"
            tabIndex={0}
            data-campaign={i}
            aria-pressed={selected === i}
            aria-label={`${name}, ${period}, ${plural(campaign.days, 'day')}${broken ? ', breaks a plant rule' : ''}`}
            onKeyDown={(event) => onKey(event, i)}
            onFocus={() => onFocus(i)}
            className={`gantt-bar ${selected === i ? 'is-selected' : ''} ${dragged ? 'is-dragged' : ''}`}
            style={{
              left: starts[i] * dayW,
              width: width + (slantRight ? dayW : 0),
              transform: dragged ? `translateX(${drag.offset}px)` : undefined,
              opacity: highlight && highlight !== campaign.grade ? 0.22 : 1,
            }}
          >
            <div
              className="gantt-fill"
              style={{ background: gradeColor(campaign.grade), color: gradeInk(campaign.grade), clipPath: campaignShape(width, dayW, slantLeft, slantRight) }}
              onPointerDown={(event) => {
                event.currentTarget.parentElement?.focus({ preventScroll: true });
                onLeave();
                begin(event, 'move', i);
              }}
              onPointerMove={(event) => {
                if (drag) return;
                onHover(event, (
                  <>
                    <div className="font-semibold text-slate-900">{name}, {plural(campaign.days, 'day')}</div>
                    <div>{period}</div>
                    <div>{formatRounded(tons[i])} t planned</div>
                    {slantLeft && <div className="text-slate-500">Changes from {dispOf(campaigns[i - 1].grade, grades)} on {formatShortDay(result.days[starts[i]].iso)}</div>}
                  </>
                ));
              }}
              onPointerLeave={onLeave}
            >
              {room < 30 && room >= 14 && (
                <span className="gantt-text text-[11px]" style={{ left: slantLeft ? dayW * 0.6 + 2 : 4 }}>{campaign.days} d</span>
              )}
              {room >= 30 && (
                <span className="gantt-text" style={{ left: slantLeft ? dayW * 0.6 + 4 : 8, width: room + (slantRight ? dayW * 0.4 : 0) }}>
                  <span className="truncate text-xs font-semibold leading-4">{name}</span>
                  <span className="truncate text-[11px] leading-4 opacity-90">
                    {campaign.days} d{room >= 88 && !drag ? `, ${formatRounded(tons[i])} t` : ''}
                  </span>
                </span>
              )}
            </div>
          </div>
        );
      })}

      {/* the edges come after the bars, so they are always on top */}
      {campaigns.slice(0, -1).map((campaign, i) => {
        const slant = campaigns[i + 1].grade !== campaign.grade;
        if (drag?.kind === 'move') return null;
        return (
          <div
            key={i}
            className={`gantt-edge ${drag?.kind === 'resize' && drag.index === i ? 'is-dragged' : ''}`}
            style={{ left: (starts[i] + campaign.days) * dayW + (slant ? dayW / 2 : 0) }}
            title={`Drag to make ${dispOf(campaign.grade, grades)} longer or shorter`}
            onPointerDown={(event) => {
              onLeave();
              begin(event, 'resize', i);
            }}
          />
        );
      })}
    </div>
  );
}
