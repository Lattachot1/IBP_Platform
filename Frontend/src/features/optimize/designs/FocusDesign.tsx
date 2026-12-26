import { useState } from 'react';

import { HoverCard, useHover } from '@/components/ui/HoverCard';

import { DragImpact } from '../gantt/DragImpact';
import { dispOf, gradeColor } from '../grades';
import type { PlanSession } from '../PlanSession';
import { ChartHead, DueChart, DueKeys, StockChart, StockKeys, useWidth } from './charts';
import { CleaningLanes, DayAxis } from './DayAxis';
import { EffectNote, LengthChart, ProductBand, ProductFigures, ProductOrders, RunControls, RunProduct, beforeOf } from './parts';
import { productView } from './productView';
import { RunLane } from './RunLane';
import { useRunDrag, type Focus } from './useFocus';

const GUTTER = 48;
const NARROWEST_DAY = 11;

/** Design 1: one timeline, the charts of the chosen product on the same days, and its controls beside them. */
export function FocusDesign({ session, focus }: { session: PlanSession; focus: Focus }) {
  const { plan, grades, productNames } = session;
  const { draft, result } = plan!;
  const [box, room] = useWidth<HTMLDivElement>();
  const [day, setDay] = useState<number | null>(null);
  const { hover, show, hide } = useHover();
  const dayW = Math.max(NARROWEST_DAY, (room - GUTTER) / result.days.length);
  const axis = { gutter: GUTTER, dayW };
  const runs = useRunDrag(session, focus, dayW);
  const base = beforeOf(session);
  const view = productView(result, focus.group);
  const before = base && productView(base, focus.group);
  const chart = { result, view, before, axis, day, onDay: setDay, onHover: show, onLeave: hide };

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
      <section className="card min-w-0 self-start" aria-label="Schedule and charts">
        <div className="flex flex-wrap gap-1.5 px-5 pb-3 pt-4" role="group" aria-label="Product">
          {grades.map((g) => {
            const on = focus.group === g.id;
            const { onTime, orders } = productView(result, g.id);
            return (
              <button key={g.id} type="button" aria-pressed={on} onClick={() => focus.selectGroup(g.id)}
                className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[13px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ube-600 ${on ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 text-slate-800 hover:border-slate-400'}`}>
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: gradeColor(g.id) }} aria-hidden="true" />
                {g.disp}
                <span className={`text-xs font-normal tabular-nums ${on ? 'text-slate-300' : 'text-slate-600'}`} title="Orders on time">{onTime}/{orders.length}</span>
              </button>
            );
          })}
        </div>
        <div className="overflow-x-auto px-5 pb-4">
          <div ref={box}>
            <DayAxis result={result} axis={axis} day={day} />
            <div style={{ marginLeft: GUTTER }} className="py-1">
              <RunLane session={session} focus={focus} runs={runs} dayW={dayW} height={60} fade onHover={show} onLeave={hide} />
            </div>
            <div className="mt-2"><CleaningLanes result={result} axis={axis} onHover={show} onLeave={hide} /></div>
            <div className="mt-6">
              <ChartHead title={`${dispOf(focus.group, grades)} in stock and orders waiting, tons`}><StockKeys view={view} before={!!before} /></ChartHead>
              <StockChart {...chart} height={210} />
            </div>
            <div className="mt-5">
              <ChartHead title={`${dispOf(focus.group, grades)} orders to load each day, tons`}><DueKeys /></ChartHead>
              <DueChart {...chart} height={120} names={productNames} />
            </div>
          </div>
        </div>
        <div className="border-t border-slate-100 px-5 py-4"><ProductOrders session={session} view={view} most={9} wide /></div>
      </section>

      <aside className="card overflow-hidden xl:sticky xl:top-4 xl:self-start" aria-label="The chosen product">
        <ProductBand session={session} group={focus.group} />
        <div className="space-y-5 p-5">
          <ProductFigures view={view} before={before} />
          {focus.campaign !== null ? (
            <>
              <RunControls session={session} focus={focus} />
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
            <p className="text-sm text-slate-600">The plan makes no {dispOf(focus.group, grades)}. Click a run on the timeline to turn it into this product.</p>
          )}
        </div>
      </aside>
      <HoverCard above={!!runs.drag} hover={runs.drag
        ? { x: runs.drag.x, y: runs.drag.y, content: <DragImpact drag={runs.drag} draft={draft} result={result} before={base} start={plan!.steps[plan!.at].result} economics={null} grades={grades} /> }
        : hover} />
    </div>
  );
}
