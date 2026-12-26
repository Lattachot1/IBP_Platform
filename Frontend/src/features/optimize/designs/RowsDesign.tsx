import { useState } from 'react';
import { ChevronDown, Plus } from 'lucide-react';

import { HoverCard, useHover } from '@/components/ui/HoverCard';
import { formatRounded, formatShortDay, plural } from '@/lib/format';

import { DragImpact } from '../gantt/DragImpact';
import { niceTop } from '../gantt/timeline';
import { dispOf, gradeColor } from '../grades';
import type { PlanSession } from '../PlanSession';
import { ChartHead, DueChart, DueKeys, Key, LATE, StockChart, StockKeys, useWidth, type Axis } from './charts';
import { CleaningLanes, DayAxis } from './DayAxis';
import { EffectColumns, EffectNote, LengthChart, ProductFigures, ProductOrders, RunControls, RunProduct, beforeOf } from './parts';
import { paintDays, productView, newRunDays } from './productView';
import { RunLane } from './RunLane';
import { useRunDrag, type Focus } from './useFocus';
import { useOptionEffects } from './useOptionEffects';

const NARROWEST_DAY = 12;
const RUN_H = 36;
const WAIT_H = 16;
/** px a column of "add a run" needs for its number */
const COLUMN_W = 34;

/** What one more run of the product would do, by the day it starts. */
export function AddRun({ session, focus, axis }: { session: PlanSession; focus: Focus; axis: Axis }) {
  const { draft, result } = session.plan!;
  const days = result.days.length;
  const length = newRunDays(session.rules, focus.group);
  const every = Math.max(1, Math.ceil(COLUMN_W / axis.dayW));
  const starts = Array.from({ length: Math.ceil((days - length + 1) / every) }, (_, i) => i * every);
  const add = (from: number) => paintDays(draft, from, from + length - 1, focus.group);
  const possible = starts.filter((s) => JSON.stringify(add(s).campaigns) !== JSON.stringify(draft.campaigns));
  const effects = useOptionEffects(session, possible.map((s) => ({ key: String(s), draft: add(s) })));
  return (
    <div style={{ marginLeft: axis.gutter - ((every - 1) / 2) * axis.dayW, width: starts.length * every * axis.dayW }}>
        <EffectColumns
          height={112}
          items={starts.map((s) => ({
            key: String(s), label: String(Number(result.days[s].iso.slice(8))), name: `${plural(length, 'day')} from ${formatShortDay(result.days[s].iso)}`,
            effect: effects[s], now: !possible.includes(s),
            onPick: () => focus.change(add(s), s),
          }))}
        />
    </div>
  );
}

/** Design 2: a row per product. Its runs, its late orders, and everything else about it once the row is open. */
export function RowsDesign({ session, focus }: { session: PlanSession; focus: Focus }) {
  const { plan, grades, rules, productNames } = session;
  const { draft, result } = plan!;
  const [box, room] = useWidth<HTMLDivElement>();
  const [day, setDay] = useState<number | null>(null);
  const [closed, setClosed] = useState(false);
  const { hover, show, hide } = useHover();
  const [ghost, setGhost] = useState<{ group: string; day: number } | null>(null);
  const gutter = room < 700 ? 112 : 176;
  const dayW = Math.max(NARROWEST_DAY, (room - gutter) / result.days.length);
  const axis = { gutter, dayW };
  const runs = useRunDrag(session, focus, dayW);
  const base = beforeOf(session);
  const views = grades.map((g) => productView(result, g.id));
  const worst = niceTop(Math.max(0, ...views.flatMap((v) => v.waiting)));

  const lengthOf = (group: string) => newRunDays(rules, group);
  const ghostStart = ghost && Math.min(ghost.day, result.days.length - lengthOf(ghost.group));

  return (
    <section className="card" aria-label="Schedule by product">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-5 pt-4 text-[13px] text-slate-600">
        <span>Click a product to open it. Click an empty place in its row to make it there.</span>
        <span className="text-xs"><Key color={LATE}>Orders waiting, up to {formatRounded(worst)} t</Key></span>
      </div>
      <div className="overflow-x-auto px-5 pb-4 pt-2">
        <div ref={box}>
          <DayAxis result={result} axis={axis} day={day} />
          {views.map((view) => {
            const open = view.group === focus.group && !closed;
            const before = base && productView(base, view.group);
            const chart = { result, view, before, axis, day, onDay: setDay, onHover: show, onLeave: hide };
            const w = Math.min(16, Math.max(3, dayW - 3));
            return (
              <div key={view.group} className={`w-fit min-w-full border-t border-slate-200 ${open ? 'bg-slate-50' : ''}`}>
                <div className="flex">
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => { if (open) setClosed(true); else { setClosed(false); if (view.group !== focus.group) focus.selectGroup(view.group); } }}
                    className={`sticky left-0 z-10 flex shrink-0 items-center gap-2 py-2 pr-2 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-ube-600 ${open ? 'bg-slate-50' : 'bg-white hover:bg-slate-50'}`}
                    style={{ width: gutter }}
                  >
                    <span className="h-9 w-1.5 shrink-0 rounded-full" style={{ background: gradeColor(view.group) }} aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-slate-900">{dispOf(view.group, grades)}</span>
                      <span className="block truncate text-xs tabular-nums text-slate-600">{view.orders.length ? `${view.onTime} of ${view.orders.length} on time` : 'No orders'}</span>
                    </span>
                    <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
                  </button>
                  <div
                    className="relative cursor-copy py-2"
                    style={{ width: result.days.length * dayW }}
                    onPointerMove={(event) => {
                      if (runs.drag || (event.target as HTMLElement).closest('.run, .run-edge')) { setGhost(null); return; }
                      setGhost({ group: view.group, day: Math.max(0, Math.floor((event.clientX - event.currentTarget.getBoundingClientRect().left) / dayW)) });
                    }}
                    onPointerLeave={() => setGhost(null)}
                    onClick={() => {
                      if (ghost?.group !== view.group || ghostStart === null) return;
                      setClosed(false);
                      setGhost(null);
                      focus.change(paintDays(draft, ghostStart, ghostStart + lengthOf(view.group) - 1, view.group), ghostStart);
                    }}
                  >
                    {result.days.map((d, i) => (d.wknd ? <span key={d.iso} className="absolute inset-y-0 bg-slate-200/40" style={{ left: i * dayW, width: dayW }} aria-hidden="true" /> : null))}
                    {ghost?.group === view.group && ghostStart !== null && (
                      <span className="pointer-events-none absolute top-2 z-10 flex items-center justify-center rounded-lg border-2 border-dashed border-slate-500 bg-white/80 text-xs font-medium text-slate-800"
                        style={{ left: ghostStart * dayW, width: lengthOf(view.group) * dayW, height: RUN_H }}>
                        <Plus className="h-4 w-4" aria-hidden="true" />
                      </span>
                    )}
                    <RunLane session={session} focus={focus} runs={runs} dayW={dayW} height={RUN_H} only={view.group} onHover={show} onLeave={hide} />
                    <svg className="pointer-events-none relative mt-1 block" width={result.days.length * dayW} height={WAIT_H} role="img" aria-label={`Orders of ${view.group} waiting`}>
                      {view.waiting.map((v, i) => (v > 0 ? <rect key={i} x={(i + 0.5) * dayW - w / 2} width={w} rx={1.5} height={Math.max(2, (v / worst) * WAIT_H)} fill={LATE} /> : null))}
                    </svg>
                  </div>
                </div>

                {open && (
                  <div className="unfolds pb-5 pt-1">
                    <div className="sticky left-0 w-fit max-w-full pb-3"><ProductFigures view={view} before={before} /></div>
                    <ChartHead title="In stock and orders waiting, tons"><StockKeys view={view} before={!!before} /></ChartHead>
                    <StockChart {...chart} height={170} />
                    <div className="mt-4">
                      <ChartHead title="Orders to load each day, tons"><DueKeys /></ChartHead>
                      <DueChart {...chart} height={90} names={productNames} />
                    </div>
                    <div className="mt-4">
                      <ChartHead title={`Orders on time with ${plural(lengthOf(view.group), 'more day', 'more days')} of ${dispOf(view.group, grades)}, by first day`}>Click a column to add the run</ChartHead>
                      <AddRun session={session} focus={focus} axis={axis} />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          <div className="border-t border-slate-200 pt-3"><CleaningLanes result={result} axis={axis} onHover={show} onLeave={hide} /></div>
        </div>
      </div>

      {!closed && (
        <div className="grid grid-cols-1 gap-x-8 gap-y-6 border-t border-slate-200 p-5 md:grid-cols-2 xl:grid-cols-[1fr_1fr_1.4fr_1.1fr]">
          {focus.campaign !== null ? (
            <>
              <div>
                <h3 className="mb-3 flex items-center gap-2 text-[13px] font-semibold text-slate-900">
                  <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: gradeColor(focus.group) }} aria-hidden="true" />The chosen run of {dispOf(focus.group, grades)}
                </h3>
                <RunControls session={session} focus={focus} />
              </div>
              <div>
                <h3 className="text-[13px] font-semibold text-slate-900">Orders on time with another length</h3>
                <LengthChart session={session} focus={focus} />
              </div>
              <div>
                <h3 className="mb-2 text-[13px] font-semibold text-slate-900">Make another product in this run</h3>
                <RunProduct session={session} focus={focus} />
                <EffectNote />
              </div>
            </>
          ) : (
            <p className="text-sm text-slate-600 md:col-span-2 xl:col-span-3">The plan makes no {dispOf(focus.group, grades)}. Click a column above, or an empty place in its row, to add a run.</p>
          )}
          <ProductOrders session={session} view={views.find((v) => v.group === focus.group)!} most={4} />
        </div>
      )}
      <HoverCard above={!!runs.drag} hover={runs.drag
        ? { x: runs.drag.x, y: runs.drag.y, content: <DragImpact drag={runs.drag} draft={draft} result={result} before={base} start={plan!.steps[plan!.at].result} economics={null} grades={grades} /> }
        : hover} />
    </section>
  );
}
