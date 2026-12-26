import { useEffect, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';

import { HoverCard, useHover } from '@/components/ui/HoverCard';
import { formatMonth, formatRounded, plural } from '@/lib/format';

import { changesOf } from '../../designs/board';
import { ChartHead, DueChart, DueKeys, LATE, StockChart, StockKeys, isMonday, useWidth } from '../../designs/charts';
import { beforeOf } from '../../designs/parts';
import { newRunDays, paintDays, productView } from '../../designs/productView';
import { AddRun } from '../../designs/RowsDesign';
import { useBoardDrag } from '../../designs/useBoardDrag';
import { DragImpact } from '../../gantt/DragImpact';
import { campaignTons } from '../../gantt/timeline';
import { dispOf, gradeColor, gradeInk } from '../../grades';
import { campaignStarts, conflictDaysOf } from '../../manualPlan';
import type { PlanSession } from '../../PlanSession';
import { lowestStock } from '../facts';
import { Orders } from '../Orders';
import { useToday, type Pick } from '../pick';
import { dates } from '../words';
import { ReactorLanes } from './ReactorLanes';
import { SidePanel } from './SidePanel';

import '../lab.css';

const NARROWEST_DAY = 10;
const LANE = 68;
const ROW_H = 38;
const BLOCK_H = 27;
const WAIT_H = 5;

/**
 * The plan on one time line, with the charts of the chosen product on the same
 * days under it, and its controls beside it. `rows`: one row for each product
 * instead of one line for all of them.
 */
export function TimelineDesign({ session, focus: pick, rows = false }: { session: PlanSession; focus: Pick; rows?: boolean }) {
  const { plan, grades, rules, editor, productNames } = session;
  const { result } = plan!;
  const today = useToday(session);
  const [box, room] = useWidth<HTMLDivElement>();
  const [day, setDay] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [ghost, setGhost] = useState<{ group: string; day: number } | null>(null);
  const { hover, show, hide } = useHover();
  useEffect(() => setAdding(false), [pick.group, pick.campaign, pick.cleaning]);

  const count = result.days.length;
  const gutter = rows ? (room < 600 ? 92 : 128) : 60;
  const dayW = Math.max(NARROWEST_DAY, (room - gutter) / count);
  const width = count * dayW;
  const axis = { gutter, dayW };
  // on a narrow screen the days before today are to the left of what is shown first
  const scroller = useRef<HTMLDivElement>(null);
  const placed = useRef(false);
  useEffect(() => {
    const at = scroller.current;
    if (placed.current || !at || today === null || at.scrollWidth < at.clientWidth + 8) return;
    placed.current = true;
    at.scrollLeft = (today - 3) * dayW;
  }, [today, dayW]);
  const { drag, begin } = useBoardDrag({
    draft: plan!.draft, dayW, editor, shift: pick.shift,
    rowAt: (grade, dy) => (rows ? grades[Math.max(0, Math.min(grades.length - 1, grades.findIndex((g) => g.id === grade) + Math.round(dy / ROW_H)))].id : grade),
    onStart: (grip) => { hide(); setGhost(null); if (grip.kind !== 'clean') pick.show(grip.index, plan!.draft.campaigns[grip.index].grade); },
    onClick: (grip) => pick.show(grip.index, plan!.draft.campaigns[grip.index].grade),
    onDrop: (done, campaign) => pick.show(campaign, done.campaigns[campaign].grade),
  });
  const draft = drag?.draft ?? plan!.draft;
  const starts = campaignStarts(draft);
  const tons = campaignTons(draft, result);
  const broken = conflictDaysOf(result);
  const base = beforeOf(session);
  const views = grades.map((g) => productView(result, g.id));
  const view = views[Math.max(0, grades.findIndex((g) => g.id === pick.group))];
  const before = base && productView(base, view.group);
  const mostWaiting = Math.max(1, ...views.flatMap((v) => v.waiting));
  const rowOf = (grade: string) => Math.max(0, grades.findIndex((g) => g.id === grade));
  const chart = { result, view, before, axis, day, bare: true, onDay: setDay, onHover: show, onLeave: hide };
  const ghostDays = ghost ? newRunDays(rules, ghost.group) : 0;
  const ghostStart = ghost ? Math.max(0, Math.min(ghost.day, count - ghostDays)) : 0;
  const every = dayW >= 17;
  const late = (tonsLate: number, orders: number) => (tonsLate > 0.5 ? `${formatRounded(tonsLate)} t late` : orders ? 'on time' : 'no orders');

  const blocks = draft.campaigns.map((run, i) => {
    const name = dispOf(run.grade, grades);
    const w = run.days * dayW - 2;
    const held = drag?.kind === 'move' && drag.index === i;
    const on = pick.campaign === i && !pick.cleaning;
    const shown = run.grade === view.group;
    const breaks = Array.from({ length: run.days }, (_, d) => starts[i] + d).some((d) => broken.has(d));
    const period = dates(result, starts[i], starts[i] + run.days - 1);
    const upright = !rows && w < name.length * 7.4 + 14;
    // days that are over are paler: in the run that is on, up to today
    const over = today === null ? 0 : Math.max(0, Math.min(1, (today - starts[i]) / run.days));
    const color = shown ? gradeColor(run.grade) : `color-mix(in srgb, ${gradeColor(run.grade)} 26%, white)`;
    const pale = `color-mix(in srgb, ${gradeColor(run.grade)} ${shown ? 55 : 12}%, white)`;
    return (
      <div
        key={i}
        role="button"
        tabIndex={0}
        aria-pressed={on}
        aria-label={`${name}, ${period}, ${plural(run.days, 'day')}${breaks ? ', breaks a plant rule' : ''}`}
        className={`run pointer-events-auto ${on ? 'is-on' : ''} ${held ? 'is-held' : ''} ${breaks ? 'is-broken' : ''}`}
        style={{
          inset: 'auto', left: starts[i] * dayW + 1, width: w, top: rows ? rowOf(run.grade) * ROW_H + 3 : 0, height: rows ? BLOCK_H : LANE,
          background: over > 0 ? `linear-gradient(90deg, ${pale} ${over * 100}%, ${color} ${over * 100}%)` : color,
          color: shown && !over ? gradeInk(run.grade) : '#0f172a', borderLeft: `${w < 18 ? 2 : 4}px solid ${gradeColor(run.grade)}`,
          transform: held ? `translateX(${drag.offset}px)` : undefined,
        }}
        onPointerDown={(event) => begin(event, { kind: 'move', index: i })}
        onKeyDown={(event) => pick.onKey(event, i)}
        onPointerMove={(event) => {
          if (drag) return;
          show(event, (
            <>
              <div className="font-semibold text-slate-900">{name}, {plural(run.days, 'day')}</div>
              <div>{period}, {formatRounded(tons[i])} t</div>
              <div className="text-slate-500">Drag to move it, pull its edge to change its length</div>
            </>
          ));
        }}
        onPointerLeave={hide}
      >
        {i > 0 && w >= 60 && <span className="grip left-0" onPointerDown={(event) => begin(event, { kind: 'resize', index: i, edge: i - 1 })} />}
        {rows ? (
          <span className="pointer-events-none flex h-full items-center justify-center overflow-hidden whitespace-nowrap px-1 text-xs font-semibold tabular-nums">{run.days}{w >= 30 ? ' d' : ''}{w >= 88 ? `, ${formatRounded(tons[i])} t` : ''}</span>
        ) : upright ? (
          <span className={`pointer-events-none flex h-full items-center gap-0.5 overflow-hidden ${w < 18 ? 'justify-center' : 'pl-0.5'}`}>
            <span className={`upright font-semibold ${w < 18 ? 'text-[10px] leading-[10px]' : 'text-[11.5px] leading-[14px]'}`}>{name}</span>
            {w >= 40 && <span className="whitespace-nowrap text-xs tabular-nums">{run.days} d</span>}
          </span>
        ) : (
          <span className="pointer-events-none flex h-full flex-col justify-center overflow-hidden whitespace-nowrap pl-2.5 pr-1 leading-[17px]">
            <span className="text-[13px] font-semibold">{name}</span>
            <span className="text-xs tabular-nums">{plural(run.days, 'day')}</span>
            {w >= 74 && <span className="text-xs tabular-nums">{formatRounded(tons[i])} t</span>}
          </span>
        )}
        {i < draft.campaigns.length - 1 && <span className="grip right-0" style={w < 60 ? { width: 7 } : undefined} onPointerDown={(event) => begin(event, { kind: 'resize', index: i, edge: i })} />}
      </div>
    );
  });

  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_344px] xl:grid-rows-[auto_1fr]">
      <section className="card min-w-0" aria-label="Schedule and charts">
        {!rows && (
          <div className="grid grid-cols-4 gap-1.5 px-5 pt-4 sm:grid-cols-7" role="group" aria-label="Product">
            {views.map((v) => {
              const on = view.group === v.group && !pick.cleaning;
              return (
                <button key={v.group} type="button" aria-pressed={on} onClick={() => pick.selectGroup(v.group)}
                  className={`min-w-0 rounded-lg border px-2 pb-1.5 pt-1 text-left transition-shadow focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ube-600 ${on ? 'border-slate-900 shadow-[0_0_0_1px_#0f172a]' : 'border-slate-200 hover:border-slate-400'}`}>
                  <span className="mb-1 block h-1 rounded-full" style={{ background: gradeColor(v.group) }} aria-hidden="true" />
                  <span className="block truncate text-[13px] font-semibold leading-[18px] text-slate-900">{dispOf(v.group, grades)}</span>
                  <span className={`block truncate text-xs leading-4 tabular-nums ${v.lateTons > 0.5 ? 'font-medium text-rose-700' : 'text-slate-600'}`}>{late(v.lateTons, v.orders.length)}</span>
                </button>
              );
            })}
          </div>
        )}
        <p className="px-5 pt-3 text-xs leading-4 text-slate-600">
          {rows ? 'Drag a run to another day or another row. Pull its edge to change its length. Click an empty place to add one.' : 'Drag a run to move it. Pull its edge to change its length. Click anything for its details.'}
        </p>

        <div ref={scroller} className="overflow-x-auto overflow-y-hidden px-5 pb-4">
          <div
            ref={box}
            className="relative select-none"
            style={{ minWidth: gutter + count * NARROWEST_DAY }}
            onPointerMove={(event) => {
              const at = Math.floor((event.clientX - event.currentTarget.getBoundingClientRect().left - gutter) / dayW);
              setDay(at >= 0 && at < count ? at : null);
            }}
            onPointerLeave={() => setDay(null)}
          >
            {/* weekends, months and the day under the pointer run through everything */}
            <div className="pointer-events-none absolute bottom-0 top-10" style={{ left: gutter, width }} aria-hidden="true">
              {result.days.map((d, i) => (d.wknd ? <span key={d.iso} className="absolute inset-y-0 bg-slate-100/70" style={{ left: i * dayW, width: dayW }} /> : null))}
              {day !== null && <span className="absolute inset-y-0 bg-ube-200/50" style={{ left: day * dayW, width: dayW }} />}
              {today !== null && <span className="absolute inset-y-0 w-0.5 bg-ube-600" style={{ left: today * dayW - 1 }} />}
            </div>

            <div className="relative h-10 text-xs text-slate-600" style={{ marginLeft: gutter, width }}>
              {result.days.map((d, i) => {
                if (i > 0 && !d.iso.endsWith('-01')) return null;
                // the word "Today" has its place, the month steps aside
                const close = today !== null && (today - i) * dayW > -22 && (today - i) * dayW < 74;
                return <span key={d.iso} className="absolute top-1 whitespace-nowrap font-semibold text-slate-900" style={{ left: close ? (today! + 0.5) * dayW + 24 : i * dayW + 2 }}>{formatMonth(d.iso)}</span>;
              })}
              {result.days.map((d, i) => (every || (isMonday(d.iso) && (today === null || Math.abs(i - today) * dayW > 20)) || i === day || i === today ? (
                <span key={d.iso} className={`absolute bottom-0.5 -translate-x-1/2 rounded px-1 tabular-nums leading-4 ${i === today ? 'z-10 bg-ube-600 font-semibold text-white' : i === day ? 'z-10 bg-slate-900 text-white' : 'bg-white'}`} style={{ left: (i + 0.5) * dayW }}>{Number(d.iso.slice(8))}</span>
              ) : null))}
              {today !== null && <span className="absolute top-1 -translate-x-1/2 font-semibold text-ube-700" style={{ left: (today + 0.5) * dayW }}>Today</span>}
            </div>

            {rows ? (
              <div className="relative">
                {views.map((v) => {
                  const on = view.group === v.group && !pick.cleaning;
                  const target = drag?.kind === 'move' && drag.grade === v.group;
                  return (
                    <div key={v.group} className={`flex border-t border-slate-200 ${target ? 'bg-ube-100/70' : on ? 'bg-slate-100/60' : ''}`} style={{ height: ROW_H }}>
                      <button type="button" aria-pressed={on} onClick={() => pick.selectGroup(v.group)}
                        className={`sticky left-0 z-20 flex shrink-0 items-center gap-2 text-left hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ube-600 ${on ? 'bg-slate-100' : 'bg-white'}`} style={{ width: gutter }}>
                        <span className="h-7 w-1.5 shrink-0 rounded-full" style={{ background: gradeColor(v.group) }} aria-hidden="true" />
                        <span className="min-w-0 leading-4">
                          <span className="block truncate text-[13px] font-semibold text-slate-900">{dispOf(v.group, grades)}</span>
                          <span className={`block truncate text-xs tabular-nums ${v.lateTons > 0.5 ? 'font-medium text-rose-700' : 'text-slate-600'}`}>{late(v.lateTons, v.orders.length)}</span>
                        </span>
                      </button>
                      <div
                        className="relative"
                        style={{ width }}
                        onPointerMove={(event) => {
                          if (drag || event.pointerType === 'touch') { setGhost(null); return; }
                          setGhost({ group: v.group, day: Math.floor((event.clientX - event.currentTarget.getBoundingClientRect().left) / dayW) });
                        }}
                        onPointerLeave={() => setGhost(null)}
                        onClick={() => { if (ghost?.group === v.group) { setGhost(null); pick.change(paintDays(draft, ghostStart, ghostStart + ghostDays - 1, v.group), ghostStart); } }}
                      >
                        {ghost?.group === v.group && (
                          <span className="pointer-events-none absolute flex items-center justify-center gap-1 overflow-hidden whitespace-nowrap rounded-lg border-2 border-dashed border-slate-500 bg-white/85 text-xs font-medium text-slate-800" style={{ left: ghostStart * dayW, width: ghostDays * dayW, height: BLOCK_H, top: 3 }}>
                            <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />{ghostDays * dayW > 58 && `${ghostDays} days`}
                          </span>
                        )}
                        <svg className="pointer-events-none absolute left-0" style={{ top: 3 + BLOCK_H + 1 }} width={width} height={WAIT_H} role="img" aria-label={`Days on which orders of ${dispOf(v.group, grades)} wait`}>
                          {v.waiting.map((tonsWaiting, i) => (tonsWaiting > 0 ? <rect key={i} x={i * dayW} width={dayW + 0.4} y={WAIT_H - Math.max(2, (tonsWaiting / mostWaiting) * WAIT_H)} height={Math.max(2, (tonsWaiting / mostWaiting) * WAIT_H)} fill={LATE} /> : null))}
                        </svg>
                      </div>
                    </div>
                  );
                })}
                <svg className="pointer-events-none absolute top-0" style={{ left: gutter }} width={width} height={ROW_H * grades.length} aria-hidden="true">
                  {changesOf(draft, rules).map((c, i) => {
                    const [a, b] = [rowOf(c.from), rowOf(c.to)];
                    if (a === b) return null;
                    return <path key={i} d={`M${c.day * dayW} ${a * ROW_H + 3 + (b > a ? BLOCK_H : 0)}V${b * ROW_H + 3 + (b > a ? 0 : BLOCK_H)}`} stroke={c.allowed ? '#94a3b8' : LATE} strokeWidth={c.allowed ? 1.5 : 2.5} />;
                  })}
                </svg>
                <div className="pointer-events-none absolute top-0" style={{ left: gutter, width }}>{blocks}</div>
              </div>
            ) : (
              <div className="relative mb-2 mt-1" style={{ marginLeft: gutter, width, height: LANE }}>{blocks}</div>
            )}

            <ReactorLanes session={session} pick={pick} axis={axis} day={day ?? today ?? 0} onHover={show} onLeave={hide} />

            {adding && (
              <div className="relative z-10 mt-3 rounded-lg border border-ube-600 bg-white pb-2 pt-2.5">
                <div className="flex items-start justify-between gap-3 px-3">
                  <p className="text-[13px] leading-5 text-slate-700"><strong className="font-semibold text-slate-900">Add {plural(newRunDays(rules, view.group), 'day')} of {dispOf(view.group, grades)}: click the first day.</strong> The numbers are orders on time, more or fewer than now.</p>
                  <button type="button" className="icon-btn border-transparent" aria-label="Close" onClick={() => setAdding(false)}><X className="h-4 w-4" /></button>
                </div>
                <AddRun session={session} focus={{ ...pick, change: (next, at) => { setAdding(false); pick.change(next, at); } }} axis={axis} />
              </div>
            )}

            <div className="relative mt-4">
              <div className="sticky left-0 w-max max-w-full"><ChartHead title={`${dispOf(view.group, grades)} in stock and orders waiting, tons`}><StockKeys view={view} before={!!before} /></ChartHead></div>
              <StockChart {...chart} height={178} lowest={lowestStock(view, today ?? 0)} />
            </div>
            <div className="relative mt-4">
              <div className="sticky left-0 w-max max-w-full"><ChartHead title={`${dispOf(view.group, grades)} orders to load each day, tons`}><DueKeys /></ChartHead></div>
              <DueChart {...chart} height={100} names={productNames} />
            </div>
          </div>
        </div>
      </section>

      <aside className="card overflow-hidden xl:sticky xl:top-4 xl:col-start-2 xl:row-span-2 xl:row-start-1" aria-label="Details">
        <SidePanel session={session} pick={pick} adding={adding} onAdd={() => setAdding(!adding)} />
      </aside>
      <section className="card min-w-0 px-5 py-4" aria-label="Orders of the product"><Orders key={view.group} session={session} group={view.group} most={9} wide /></section>
      <HoverCard above={!!drag} hover={drag ? {
        x: drag.x, y: drag.y, content: <DragImpact drag={drag} draft={draft} result={result} before={base} start={plan!.steps[plan!.at].result} economics={null} grades={grades} />,
      } : hover} />
    </div>
  );
}

export const RowsTimeline = (props: { session: PlanSession; focus: Pick }) => <TimelineDesign {...props} rows />;
