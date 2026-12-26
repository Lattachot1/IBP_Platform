import { useRef, useState, type PointerEvent } from 'react';

import { HoverCard, useHover } from '@/components/ui/HoverCard';
import { addDays, daysBetween, mondayOf } from '@/lib/dates';
import { formatRounded, formatShortDay, plural } from '@/lib/format';

import { dispOf, gradeColor, gradeInk } from '../grades';
import { campaignAt, campaignStarts, conflictDaysOf } from '../manualPlan';
import type { PlanSession } from '../PlanSession';
import { ordersByDueDay } from '../gantt/timeline';
import { ChartHead, DueChart, DueKeys, Key, LATE, READY, SupplyChart, SupplyKeys, useWidth } from './charts';
import { EffectNote, LengthChart, ProductBand, ProductChoice, ProductFigures, ProductOrders, beforeOf } from './parts';
import { paintDays, productView } from './productView';
import type { Focus } from './useFocus';

const GUTTER = 44;
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** The part of a run that lies in one week. */
function piecesOf(week: number, starts: number[], days: number[]) {
  return starts.flatMap((start, run) => {
    const from = Math.max(start, week);
    const to = Math.min(start + days[run], week + 7);
    return from < to ? [{ run, from, days: to - from, first: from === start, last: to === start + days[run] }] : [];
  });
}

/** Design 3: the plan as a calendar. Drag over days, then pick what to make on them. */
export function CalendarDesign({ session, focus }: { session: PlanSession; focus: Focus }) {
  const { plan, grades, productNames } = session;
  const { draft, result } = plan!;
  const { hover, show, hide } = useHover();
  const [charts, room] = useWidth<HTMLDivElement>(420);
  const [day, setDay] = useState<number | null>(null);
  /** days marked by the planner; without any, the run on show counts */
  const [marked, setMarked] = useState<{ from: number; to: number; plan: unknown } | null>(null);
  const [marking, setMarking] = useState(false);
  const anchor = useRef(0);

  const count = result.days.length;
  const starts = campaignStarts(draft);
  const lengths = draft.campaigns.map((c) => c.days);
  const run = focus.campaign;
  const own = run === null ? null : { from: starts[run], to: starts[run] + lengths[run] - 1 };
  const range = marked && marked.plan === draft ? marked : own;
  const byHand = !!marked && marked.plan === draft;

  const monday = mondayOf(result.start_date);
  const weeks = Array.from({ length: Math.ceil((daysBetween(monday, result.start_date) + count) / 7) }, (_, w) => daysBetween(result.start_date, addDays(monday, w * 7)));
  const due = ordersByDueDay(result);
  const mostDue = Math.max(1, ...due.map((d) => d.onTime + d.late));
  const broken = conflictDaysOf(result);
  const base = beforeOf(session);
  const view = productView(result, focus.group);
  const before = base && productView(base, focus.group);
  const axis = { gutter: GUTTER, dayW: Math.max(3, (room - GUTTER) / count) };
  const chart = { result, view, before, axis, day, onDay: setDay, onHover: show, onLeave: hide };

  const mark = (a: number, b: number) => setMarked({ from: Math.min(a, b), to: Math.max(a, b), plan: draft });
  const chooseDay = (d: number) => { setMarked(null); focus.selectRun(campaignAt(draft, d)); };
  const dayUnder = (event: PointerEvent) => {
    const cell = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-day]');
    return cell ? Number(cell.dataset.day) : null;
  };
  const inRange = (d: number) => !!range && d >= range.from && d <= range.to;
  const text = (d: number) => formatShortDay(result.days[d].iso);
  const current = range && result.days.slice(range.from, range.to + 1).length && new Set(Array.from({ length: range.to - range.from + 1 }, (_, i) => draft.campaigns[campaignAt(draft, range.from + i)].grade));
  const single = current && current.size === 1 ? Array.from(current)[0] : null;

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_460px]">
      <section className="card min-w-0 self-start overflow-hidden" aria-label="Calendar">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-3 text-xs text-slate-600">
          <span className="text-[13px]">Drag over days to change what they make. Click a day for its product.</span>
          <span className="flex flex-wrap gap-x-3"><Key color={READY}>Orders to load, ready</Key><Key color={LATE}>Late or not covered</Key></span>
        </div>
        <div className="grid grid-cols-7 border-y border-slate-200 bg-slate-50 text-center text-xs font-medium leading-7 text-slate-600">
          {WEEKDAYS.map((d) => <span key={d}>{d}</span>)}
        </div>
        <div
          className="select-none"
          onPointerDown={(event) => {
            const at = dayUnder(event);
            if (event.button !== 0 || at === null || event.pointerType === 'touch') return;
            event.preventDefault();
            anchor.current = event.shiftKey && range ? range.from : at;
            setMarking(true);
            hide();
            if (event.shiftKey) mark(anchor.current, at);
          }}
          onPointerMove={(event) => {
            const at = dayUnder(event);
            if (!marking || at === null) return;
            if (at !== anchor.current || byHand) mark(anchor.current, at);
          }}
          onPointerUp={(event) => {
            if (!marking) return;
            setMarking(false);
            const at = dayUnder(event);
            if (at === anchor.current && !event.shiftKey) chooseDay(at);
            // the charts follow the marked days
            else if (at !== null) focus.selectRun(campaignAt(draft, Math.min(anchor.current, at)));
          }}
          onPointerLeave={() => setMarking(false)}
        >
          {weeks.map((week) => (
            <div key={week} className="relative grid grid-cols-7">
              {WEEKDAYS.map((name, i) => {
                const d = week + i;
                if (d < 0 || d >= count) return <span key={name} className="h-[92px] border-b border-r border-slate-100 bg-slate-50 last:border-r-0" />;
                const { iso, wknd } = result.days[d];
                const load = due[d];
                const height = (tons: number) => (tons > 0 ? Math.max(3, (tons / mostDue) * 26) : 0);
                return (
                  <button
                    key={name}
                    type="button"
                    data-day={d}
                    aria-label={`${formatShortDay(iso)}: ${dispOf(draft.campaigns[campaignAt(draft, d)].grade, grades)}, ${plural(load.orders.length, 'order')} to load`}
                    aria-pressed={inRange(d)}
                    onClick={(event) => { if (event.detail === 0 || (event.nativeEvent as globalThis.PointerEvent).pointerType === 'touch') chooseDay(d); }}
                    onPointerMove={(event) => {
                      if (marking) return;
                      show(event, (
                        <>
                          <div className="font-semibold text-slate-900">{formatShortDay(iso)}{result.days[d].rx ? `, ${result.days[d].rx}` : ''}</div>
                          {result.days[d].parts.map((p) => <div key={p.grade}>Makes {formatRounded(p.tons)} t of {dispOf(p.grade, grades)}</div>)}
                          {load.orders.length > 0 && <div>{plural(load.orders.length, 'order')} to load, {formatRounded(load.onTime + load.late)} t{load.late ? `, ${formatRounded(load.late)} t of it late` : ''}</div>}
                          {(result.days[d].p1 === 'clean' || result.days[d].p2 === 'clean') && <div>Cleaning {result.days[d].p1 === 'clean' ? 'RX1-2' : 'RX3-4'}</div>}
                        </>
                      ));
                    }}
                    onPointerLeave={hide}
                    className={`relative h-[92px] border-b border-r border-slate-100 text-left align-top last:border-r-0 focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ube-600 ${inRange(d) ? 'bg-ube-100' : wknd ? 'bg-slate-50 hover:bg-slate-100' : 'bg-white hover:bg-slate-50'}`}
                  >
                    <span className={`absolute left-2 top-1.5 text-xs tabular-nums leading-4 ${iso.endsWith('-01') || d === 0 ? 'font-semibold text-slate-900' : 'text-slate-600'}`}>
                      {iso.endsWith('-01') || d === 0 ? formatShortDay(iso) : Number(iso.slice(8))}
                    </span>
                    {load.orders.length > 0 && (
                      <span className="absolute bottom-1.5 left-2 right-2 flex items-end gap-1.5">
                        <span className="flex w-3 flex-col gap-0.5" aria-hidden="true">
                          {load.late > 0 && <span className="rounded-t-[3px]" style={{ height: height(load.late), background: LATE }} />}
                          {load.onTime > 0 && <span className={load.late > 0 ? '' : 'rounded-t-[3px]'} style={{ height: height(load.onTime), background: READY }} />}
                        </span>
                        <span className="hidden text-[11px] tabular-nums leading-3 text-slate-600 sm:inline">{formatRounded(load.onTime + load.late)} t</span>
                      </span>
                    )}
                    {broken.has(d) && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-red-600" title="Breaks a plant rule" />}
                  </button>
                );
              })}
              {piecesOf(week, starts, lengths).map((piece) => {
                const { grade, days } = draft.campaigns[piece.run];
                return (
                  <div
                    key={piece.run}
                    aria-hidden="true"
                    className="pointer-events-none absolute top-[25px] h-[26px] overflow-hidden px-2 text-xs font-semibold leading-[26px]"
                    style={{
                      left: `calc(${((piece.from - week) / 7) * 100}% + ${piece.first ? 3 : 0}px)`,
                      width: `calc(${(piece.days / 7) * 100}% - ${(piece.first ? 3 : 0) + (piece.last ? 3 : 0)}px)`,
                      background: gradeColor(grade), color: gradeInk(grade),
                      boxShadow: piece.run === run ? 'inset 0 0 0 2px #0f172a' : undefined,
                      borderRadius: `${piece.first ? 7 : 0}px ${piece.last ? 7 : 0}px ${piece.last ? 7 : 0}px ${piece.first ? 7 : 0}px`,
                    }}
                  >
                    <span className="block truncate">{dispOf(grade, grades)}{piece.first && piece.days > 1 ? `, ${days} d` : ''}</span>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </section>

      <aside className="card min-w-0 overflow-hidden xl:sticky xl:top-4 xl:self-start" aria-label="The chosen days">
        <ProductBand session={session} group={focus.group} />
        <div className="space-y-5 p-5">
          <ProductFigures view={view} before={before} />
          <div ref={charts} className="space-y-4">
            <div>
              <ChartHead title="Available and ordered so far, tons"><SupplyKeys view={view} before={!!before} /></ChartHead>
              <SupplyChart {...chart} height={170} />
            </div>
            <div>
              <ChartHead title="Orders to load each day, tons"><DueKeys /></ChartHead>
              <DueChart {...chart} height={80} names={productNames} />
            </div>
          </div>
          {range && (
            <div>
              <div className="mb-2 flex flex-wrap items-center gap-2 text-[13px]">
                <h3 className="font-semibold text-slate-900">Make on</h3>
                {(['from', 'to'] as const).map((end) => (
                  <label key={end} className="inline-flex items-center gap-2 text-slate-600">
                    {end === 'to' && 'to'}
                    <select className="field px-2 py-1 text-[13px]" aria-label={end === 'from' ? 'First day' : 'Last day'} value={range[end]}
                      onChange={(event) => mark(end === 'from' ? Number(event.target.value) : range.from, end === 'to' ? Number(event.target.value) : range.to)}>
                      {result.days.map((d, i) => <option key={d.iso} value={i} disabled={end === 'from' ? i > range.to : i < range.from}>{text(i)}</option>)}
                    </select>
                  </label>
                ))}
                <span className="text-slate-600">{plural(range.to - range.from + 1, 'day')}</span>
              </div>
              <ProductChoice
                session={session}
                current={single}
                options={grades.map((g) => ({ grade: g.id, draft: paintDays(draft, range.from, range.to, g.id) }))}
                onPick={(next) => { setMarked(null); focus.change(next, range.from); }}
              />
              <EffectNote />
            </div>
          )}
          {run !== null && !byHand && (
            <div>
              <h3 className="text-[13px] font-semibold text-slate-900">Orders on time with another length of this run</h3>
              <LengthChart session={session} focus={focus} />
            </div>
          )}
          <ProductOrders session={session} view={view} most={4} />
        </div>
      </aside>
      <HoverCard hover={marking ? null : hover} />
    </div>
  );
}
