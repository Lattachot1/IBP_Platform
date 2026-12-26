import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Minus, Plus, Redo2, SlidersHorizontal, Undo2 } from 'lucide-react';

import { HoverCard, useHover } from '@/components/ui/HoverCard';
import { Popover } from '@/components/ui/Popover';
import { groupsOfMaterials } from '@/features/plans/figures';
import type { Economics } from '@/features/prices/api';
import { daysBetween, todayIso } from '@/lib/dates';
import { formatMonth, formatRounded, formatShortDay } from '@/lib/format';

import { gradeColor } from '../grades';
import {
  CLEAN_DAYS, PAIRS, campaignAt, campaignStarts, conflictDaysOf, moveCampaign, normalize, removeCampaign, resizeAndShift, resizeCampaign, type Draft,
} from '../manualPlan';
import type { PlanSession } from '../PlanSession';
import type { OptimizeResult } from '../types';
import { CampaignLane, campaignShape } from './CampaignLane';
import { OrdersLane, OverdueLane, ordersTop, overdueTop } from './DemandLanes';
import { DragImpact } from './DragImpact';
import { ReactorLane } from './ReactorLane';
import { LABEL_W, ZOOM, fitDay } from './timeline';
import { useGanttDrag } from './useGanttDrag';

/** Days and months over the plan; grade changes are not allowed on shaded days. */
function DayHeader({ result, dayW, closed, conflictDays }: { result: OptimizeResult; dayW: number; closed: Set<number>; conflictDays: Set<number> }) {
  return (
    <div className="relative h-11" style={{ width: result.days.length * dayW }}>
      {result.days.map((day, i) => {
        const newMonth = i === 0 || day.iso.endsWith('-01');
        const shown = dayW >= 19 || day.wd.startsWith('Mo');
        return (
          <div key={day.iso} className="absolute top-0 h-full text-center" style={{ left: i * dayW, width: dayW }}>
            {newMonth && <span className="absolute left-1 top-0 whitespace-nowrap text-xs font-semibold text-slate-900">{formatMonth(day.iso)}</span>}
            {shown && (
              <span className={`absolute inset-x-0 bottom-1 text-[11px] tabular-nums ${conflictDays.has(i) ? 'font-bold text-rose-700' : closed.has(i) ? 'text-slate-400' : 'text-slate-600'}`}>
                {dayW >= 38 && <span className="mr-1 text-slate-400">{day.wd.slice(0, 2)}</span>}
                {Number(day.iso.slice(8))}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** The campaigns before the edits, as a thin strip above the lane. */
function BeforeStrip({ draft, dayW }: { draft: Draft; dayW: number }) {
  const starts = campaignStarts(draft);
  return (
    <div className="relative h-2.5">
      {draft.campaigns.map((c, i) => {
        const slantLeft = i > 0;
        const slantRight = i < draft.campaigns.length - 1;
        return (
          <div
            key={i}
            className="absolute inset-y-0"
            style={{
              left: starts[i] * dayW, width: (c.days + (slantRight ? 1 : 0)) * dayW, background: gradeColor(c.grade), opacity: 0.55,
              clipPath: campaignShape(c.days * dayW, dayW, slantLeft, slantRight),
            }}
          />
        );
      })}
    </div>
  );
}

function Row({ name, note, children }: { name: ReactNode; note?: ReactNode; children: ReactNode }) {
  return (
    <div className="relative flex items-center py-[3px]">
      <div className="sticky left-0 z-20 shrink-0 self-stretch bg-white pr-2 pt-1 text-xs font-medium leading-4 text-slate-700" style={{ width: LABEL_W }}>
        {name}
        {note && <div className="font-normal text-slate-500">{note}</div>}
      </div>
      {children}
    </div>
  );
}

/** The plan on a time axis: campaigns and cleanings to drag, and what that does to the orders. */
export function Gantt({ session, economics, selected, onSelect }: {
  session: PlanSession;
  economics: Economics | null;
  selected: number | null;
  onSelect: (campaign: number | null) => void;
}) {
  const { plan, edited, reference, editor, grades, rules, origin, productNames } = session;
  const scroller = useRef<HTMLDivElement>(null);
  const lanes = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(1100);
  const [zoom, setZoom] = useState<number | null>(null);          // null: the whole plan
  const [shift, setShift] = useState(false);
  const [highlight, setHighlight] = useState<string | null>(null);
  const { hover, show, hide } = useHover();

  useEffect(() => {
    const element = scroller.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => setRoom(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const draft = plan!.draft;
  const result = plan!.result;
  const days = result.days.length;
  const fit = fitDay(room, days);
  const dayW = zoom ?? fit;
  const { drag, begin } = useGanttDrag({ draft, dayW, shift, editor, onSelect: select });

  const holidays = new Set(origin?.request.holidays ?? []);
  const closed = new Set(result.days.flatMap((d, i) => (d.wknd || holidays.has(d.iso) ? [i] : [])));
  const conflictDays = conflictDaysOf(result);
  const before = edited || drag ? plan!.steps[0] : null;
  const groupOf = groupsOfMaterials(result);
  const only = highlight ? (o: { material_no: string }) => groupOf[o.material_no] === highlight : undefined;
  const today = daysBetween(result.start_date, todayIso());
  const inPlan = grades.filter((g) => draft.campaigns.some((c) => c.grade === g.id) || before?.draft.campaigns.some((c) => c.grade === g.id));

  /** Select a campaign; the bar that is worked on also has the keyboard focus. */
  function select(index: number | null) {
    onSelect(index);
    requestAnimationFrame(() => lanes.current?.querySelector<HTMLElement>(`[data-campaign="${index}"]`)?.focus({ preventScroll: true }));
  }

  function change(next: Draft, day: number) {
    const done = normalize(next);
    select(campaignAt(done, day));
    editor.commit(done);
  }

  function onKey(event: KeyboardEvent<HTMLElement>, index: number) {
    const start = campaignStarts(draft)[index];
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (step && event.shiftKey) {
      const moved = moveCampaign(draft, index, index + step);
      if (moved !== draft) change(moved, campaignStarts(moved)[index + step]);
    } else if (step && index < draft.campaigns.length - 1) {
      change((shift ? resizeAndShift : resizeCampaign)(draft, index, draft.campaigns[index].days + step), start);
    } else if (event.key === 'Delete' && draft.campaigns.length > 1) {
      change(removeCampaign(draft, index), Math.max(0, start - 1));
    } else if (event.key === 'Enter' || event.key === ' ') {
      onSelect(selected === index ? null : index);
    } else {
      return;
    }
    event.preventDefault();
  }

  const steps = [...ZOOM.filter((w) => w > fit + 1)];
  const nextIn = steps.find((w) => w > dayW + 0.5);
  const nextOut = [...steps].reverse().find((w) => w < dayW - 0.5);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 pb-1 pt-3 print:hidden">
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Show one product group">
          {inPlan.map((g) => (
            <button
              key={g.id}
              type="button"
              aria-pressed={highlight === g.id}
              title={highlight === g.id ? 'Show every group again' : `Show only ${g.disp} and its orders`}
              onClick={() => setHighlight(highlight === g.id ? null : g.id)}
              className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium ${highlight === g.id ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
            >
              <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: gradeColor(g.id) }} aria-hidden="true" />
              {g.disp}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          <button type="button" className="icon-btn" disabled={plan!.at === 0} onClick={() => editor.jump('undo')} aria-label="Undo" title="Undo (Ctrl+Z)"><Undo2 className="h-4 w-4" /></button>
          <button type="button" className="icon-btn" disabled={plan!.at >= plan!.steps.length - 1} onClick={() => editor.jump('redo')} aria-label="Redo" title="Redo (Ctrl+Y)"><Redo2 className="h-4 w-4" /></button>
          <span className="mx-1 h-5 w-px bg-slate-200" aria-hidden="true" />
          <button type="button" className="icon-btn" disabled={zoom === null} onClick={() => setZoom(nextOut ?? null)} aria-label="Zoom out" title="Zoom out"><Minus className="h-4 w-4" /></button>
          <button type="button" className="icon-btn px-2.5 text-xs font-medium" disabled={zoom === null} onClick={() => setZoom(null)}>Whole plan</button>
          <button type="button" className="icon-btn" disabled={!nextIn} onClick={() => setZoom(nextIn ?? null)} aria-label="Zoom in" title="Zoom in"><Plus className="h-4 w-4" /></button>
          <Popover button={<SlidersHorizontal className="h-4 w-4" />} label="How editing works" buttonClass="icon-btn">
            {() => (
              <div className="space-y-4 p-4 text-sm">
                <fieldset>
                  <legend className="font-medium text-slate-900">When a campaign gets longer or shorter</legend>
                  {[
                    { on: false, text: 'The next campaign gives or takes the days' },
                    { on: true, text: 'Every later campaign moves along' },
                  ].map((mode) => (
                    <label key={mode.text} className="mt-2 flex items-start gap-2 text-slate-700">
                      <input type="radio" name="gantt-shift" className="mt-1" checked={shift === mode.on} onChange={() => setShift(mode.on)} />
                      {mode.text}
                    </label>
                  ))}
                  <p className="mt-2 text-xs text-slate-500">Hold Shift while dragging for the other way.</p>
                </fieldset>
                <label className="flex items-start gap-2 border-t border-slate-200 pt-4 text-slate-700">
                  <input type="checkbox" className="mt-1" checked={editor.arrange} onChange={(e) => editor.setArrange(e.target.checked)} />
                  <span>
                    <span className="font-medium text-slate-900">Keep the reactor cleanings within the rules</span>
                    <span className="block text-xs leading-5 text-slate-600">They move along with the campaigns. Switched off, you place each cleaning yourself.</span>
                  </span>
                </label>
              </div>
            )}
          </Popover>
        </div>
      </div>

      <div ref={scroller} className="overflow-x-auto px-4 pb-3">
        <div ref={lanes} className="relative" style={{ width: LABEL_W + days * dayW }}>
          <div className="pointer-events-none absolute inset-y-0" style={{ left: LABEL_W, width: days * dayW }} aria-hidden="true">
            {Array.from(closed).map((i) => <div key={i} className="absolute inset-y-0 bg-slate-100/80" style={{ left: i * dayW, width: dayW }} />)}
            {result.days.map((d, i) => (i > 0 && d.iso.endsWith('-01') ? <div key={d.iso} className="absolute inset-y-0 w-px bg-slate-300" style={{ left: i * dayW }} /> : null))}
            {today >= 0 && today < days && <div className="absolute bottom-0 top-11 w-px bg-ube-500" style={{ left: (today + 0.5) * dayW }} title="Today" />}
          </div>

          <Row name=""><DayHeader result={result} dayW={dayW} closed={closed} conflictDays={conflictDays} /></Row>
          {/* always there, so the lanes stay where they are when the first change is made */}
          <div className="flex h-3.5 items-center">
            {before && (
              <>
                <div className="sticky left-0 z-20 shrink-0 bg-white text-xs leading-3 text-slate-500" style={{ width: LABEL_W }}>Before</div>
                <BeforeStrip draft={before.draft} dayW={dayW} />
              </>
            )}
          </div>
          <Row name="Campaigns" note={`${draft.campaigns.length} in ${days} days`}>
            <CampaignLane
              draft={draft} result={result} dayW={dayW} grades={grades} conflictDays={conflictDays} selected={selected} highlight={highlight}
              drag={drag} begin={begin} onKey={onKey} onFocus={onSelect} onHover={show} onLeave={hide}
            />
          </Row>
          {PAIRS.map((pair) => (
            <Row key={pair} name={pair}>
              <ReactorLane
                pair={pair} result={result} draft={draft} dayW={dayW} cleaningDays={rules?.cleaning_days ?? CLEAN_DAYS} maxAge={rules?.max_age_days ?? null}
                firstAge={(pair === 'RX1-2' ? origin?.request.initial.rx12_age : origin?.request.initial.rx34_age) ?? 0}
                byHand={!editor.arrange} drag={drag} begin={begin} onHover={show} onLeave={hide}
              />
            </Row>
          ))}
          <Row name="Orders due" note={`up to ${formatRounded(ordersTop(result, only))} t`}>
            <OrdersLane result={result} dayW={dayW} only={only} names={productNames} onHover={show} onLeave={hide} />
          </Row>
          <Row name="Overdue" note={`up to ${formatRounded(overdueTop(result, before?.result ?? null, only))} t`}>
            <OverdueLane result={result} before={before?.result ?? null} dayW={dayW} only={only} onHover={show} onLeave={hide} />
          </Row>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-slate-100 px-4 py-2 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-[2px] bg-slate-400" />Ready on the due date</span>
        <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-[2px] bg-red-600" />Late or not covered</span>
        {before && <span className="inline-flex items-center gap-1.5"><i className="w-4 border-t-2 border-dashed border-slate-700" />Overdue before your changes</span>}
        <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-[2px] bg-slate-200" />No grade change (weekend, holiday)</span>
        {today >= 0 && today < days && <span className="inline-flex items-center gap-1.5"><i className="h-3 w-px bg-ube-500" />Today, {formatShortDay(todayIso())}</span>}
      </div>
      <HoverCard
        above={!!drag}
        hover={drag ? { x: drag.x, y: drag.y, content: <DragImpact drag={drag} draft={draft} result={result} before={reference?.result ?? null} start={plan!.steps[plan!.at].result} economics={economics} grades={grades} /> } : hover}
      />
    </div>
  );
}
