import { useCallback, useRef, useState } from 'react';
import { AlertTriangle, Plus } from 'lucide-react';

import { Segmented } from '@/components/ui/Segmented';
import { HoverCard } from '@/components/ui/HoverCard';
import { formatMonth, formatRounded, formatShortDay, plural } from '@/lib/format';

import { dispOf, gradeColor, gradeInk } from '../grades';
import { DragImpact } from '../gantt/DragImpact';
import { campaignTons, niceTop, ordersByDueDay, overdueByDay } from '../gantt/timeline';
import { CLEAN_DAYS, PAIRS, campaignStarts, conflictDaysOf, type Pair } from '../manualPlan';
import type { PlanSession } from '../PlanSession';
import { changesOf, reactorDays, type ReactorDay } from './board';
import { Key, LATE, isMonday, useWidth } from './charts';
import { Layer, type Anchor } from './Layer';
import { CleaningLayer, DayLayer, ProductLayer, RunLayer, longDay, reactorWords } from './layers';
import { beforeOf } from './parts';
import { newRunDays, paintDays, productView, type ProductView } from './productView';
import { useBoardDrag, type Grip } from './useBoardDrag';
import type { Focus } from './useFocus';

const ROW_H = 52;
const RUN_H = 36;
const RUN_TOP = 5;
const WAIT_H = 8;
const PAIR_H = 58;
/** the strip under the days used, in the color of the product */
const MAKES_H = 9;

type Zoom = 'plan' | 'month' | 'weeks';
const ZOOM_DAYS: Record<Zoom, number | null> = { plan: null, month: 31, weeks: 14 };

type Open =
  | { kind: 'run' | 'product' | 'rules' }
  | { kind: 'day'; day: number }
  | { kind: 'cleaning'; pair: Pair; nth: number };

const anchorOf = (element: Element): Anchor => {
  const { left, right, top, bottom } = element.getBoundingClientRect();
  return { left, right, top, bottom };
};

/** Days used since the last cleaning, as a rising line to the limit; the cleanings between them. */
function ReactorRow({ days, dayW, limit, day }: { days: ReactorDay[]; dayW: number; limit: number; day: number | null }) {
  const floor = PAIR_H - MAKES_H - 5;
  const y = (used: number) => floor - (used / limit) * (floor - 6);
  const parts: { from: number; days: ReactorDay[] }[] = [];
  days.forEach((d, i) => {
    if (d.status === 'clean') return;
    const last = parts[parts.length - 1];
    if (last && last.from + last.days.length === i) last.days.push(d);
    else parts.push({ from: i, days: [d] });
  });
  return (
    <svg width={days.length * dayW} height={PAIR_H} className="absolute inset-0" aria-hidden="true">
      <line x1={0} x2={days.length * dayW} y1={y(limit)} y2={y(limit)} stroke="#64748b" strokeWidth={1.5} strokeDasharray="6 4" />
      <line x1={0} x2={days.length * dayW} y1={floor} y2={floor} stroke="#cbd5e1" />
      {parts.map((part) => {
        const x = part.from * dayW;
        const line = `M${x} ${y(part.days[0].from)}${part.days.map((d, i) => `L${((part.from + i + 1) * dayW).toFixed(1)} ${y(d.to).toFixed(1)}`).join('')}`;
        const end = part.days[part.days.length - 1].to;
        const right = (part.from + part.days.length) * dayW;
        const text = `${plural(end, 'day')} used`;
        return (
          <g key={part.from}>
            <path d={`${line}V${floor}H${x}Z`} fill="#64748b" opacity={0.16} />
            <path d={line} fill="none" stroke="#475569" strokeWidth={2} strokeLinejoin="round" />
            {part.days.length * dayW > 84 && <text x={right - 6} y={y(end) < 22 ? y(end) + 15 : y(end) - 5} textAnchor="end" fontSize={11.5} fontWeight={600} fill="#0f172a" stroke="#ffffff" strokeWidth={3} paintOrder="stroke">{text}</text>}
          </g>
        );
      })}
      {days.map((d, i) => (d.grade ? <rect key={i} x={i * dayW} width={dayW + 0.4} y={PAIR_H - MAKES_H - 2} height={MAKES_H} fill={gradeColor(d.grade)} /> : null))}
      {day !== null && days[day].status !== 'clean' && <circle cx={(day + 1) * dayW} cy={y(days[day].to)} r={4.5} fill="#0f172a" stroke="#ffffff" strokeWidth={2} />}
    </svg>
  );
}

/** Beside the pointer in a drag: what the orders for the product do. */
function WaitingSpark({ view, before }: { view: ProductView; before: ProductView | null }) {
  const [W, H] = [232, 40];
  const top = niceTop(Math.max(1, ...view.waiting, ...(before?.waiting ?? [])));
  const w = W / view.waiting.length;
  const steps = before?.waiting.map((v, i) => `${i ? 'L' : 'M'}${(i * w).toFixed(1)} ${(H - (v / top) * H).toFixed(1)}H${((i + 1) * w).toFixed(1)}`).join('');
  return (
    <div className="mt-1.5 border-t border-slate-200 pt-1.5">
      <div className="flex justify-between gap-4"><span>Orders waiting for {view.group}</span><span className="font-medium text-slate-900">{view.onTime} of {view.orders.length} on time</span></div>
      <svg width={W} height={H + 2} className="mt-1 block" aria-hidden="true">
        {view.waiting.map((v, i) => (v > 0 ? <rect key={i} x={i * w} width={Math.max(1, w - 1)} y={H - (v / top) * H} height={(v / top) * H} fill={LATE} /> : null))}
        {steps && <path d={steps} fill="none" stroke="#334155" strokeWidth={1.5} strokeDasharray="4 3" />}
        <line x1={0} x2={W} y1={H + 0.5} y2={H + 0.5} stroke="#cbd5e1" />
      </svg>
      {before && <div className="text-slate-500">Dashed: before your changes</div>}
    </div>
  );
}

/** Design 4: the whole plan on one screen. Drag to change it, click anything to open it on top. */
export function BoardDesign({ session, focus }: { session: PlanSession; focus: Focus }) {
  const { plan, grades, rules, origin, editor } = session;
  const { result } = plan!;
  const [scroller, room] = useWidth<HTMLDivElement>(1100);
  const board = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState<Zoom>('plan');
  const [day, setDay] = useState<number | null>(null);
  const [open, setOpen] = useState<{ what: Open; anchor: Anchor; name: string } | null>(null);
  const [ghost, setGhost] = useState<{ group: string; day: number } | null>(null);
  const close = useCallback(() => setOpen(null), []);

  const count = result.days.length;
  const gutter = room < 700 ? 104 : 148;
  const dayW = Math.max(12, (room - gutter) / (ZOOM_DAYS[zoom] ? Math.min(count, ZOOM_DAYS[zoom]!) : count));
  const width = count * dayW;
  const limit = rules?.max_age_days ?? 60;
  const cleaningDays = rules?.cleaning_days ?? CLEAN_DAYS;
  const reactors = {
    'RX1-2': reactorDays(result, 'RX1-2', origin?.request.initial.rx12_age ?? 0, cleaningDays),
    'RX3-4': reactorDays(result, 'RX3-4', origin?.request.initial.rx34_age ?? 0, cleaningDays),
  };

  const show = (what: Open, element: Element | null, name: string) => {
    if (element) setOpen({ what, anchor: anchorOf(element), name });
  };
  // by the way it has gone, not by what is under the pointer: the page may move in the meantime
  const rowAt = (grade: string, dy: number) =>
    grades[Math.max(0, Math.min(grades.length - 1, grades.findIndex((g) => g.id === grade) + Math.round(dy / ROW_H)))].id;
  const elementOf = (grip: Grip) => board.current?.querySelector(grip.kind === 'clean' ? `[data-cleaning="${grip.index}"]` : `[data-run="${grip.index}"]`) ?? null;
  const nthCleaning = (index: number) => plan!.draft.cleanings.filter((c) => c.pair === plan!.draft.cleanings[index].pair && c.start < plan!.draft.cleanings[index].start).length;
  const click = (grip: Grip) => {
    if (grip.kind === 'clean') {
      const { pair } = plan!.draft.cleanings[grip.index];
      show({ kind: 'cleaning', pair, nth: nthCleaning(grip.index) }, elementOf(grip), `cleaning ${pair} ${grip.index}`);
    } else {
      focus.show(grip.index, plan!.draft.campaigns[grip.index].grade);
      show({ kind: 'run' }, elementOf(grip), `run ${grip.index} ${plan!.draft.campaigns[grip.index].grade}`);
    }
  };
  const { drag, begin } = useBoardDrag({
    draft: plan!.draft, dayW, editor, rowAt,
    onClick: click,
    onStart: () => { setOpen(null); setGhost(null); },
    onDrop: (done, campaign) => focus.show(campaign, done.campaigns[campaign].grade),
  });

  const draft = drag?.draft ?? plan!.draft;
  const starts = campaignStarts(draft);
  const tons = campaignTons(draft, result);
  const broken = conflictDaysOf(result);
  const conflicts = result.checks.filter((c) => c.level === 'conflict');
  const base = beforeOf(session);
  const views = grades.map((g) => productView(result, g.id));
  const mostWaiting = Math.max(1, ...views.flatMap((v) => v.waiting));
  const rowOf = Object.fromEntries(grades.map((g, i) => [g.id, i]));
  const ghostDays = ghost ? newRunDays(rules, ghost.group) : 0;
  const ghostStart = ghost ? Math.max(0, Math.min(ghost.day, count - ghostDays)) : 0;
  const due = day === null ? null : ordersByDueDay(result)[day];
  const waiting = day === null ? 0 : overdueByDay(result)[day];
  const inHand = drag && drag.kind !== 'clean' ? draft.campaigns[drag.index]?.grade : null;
  const dates = (from: number, days: number) => `${formatShortDay(result.days[from].iso)} to ${formatShortDay(result.days[Math.min(count, from + days) - 1].iso)}`;
  const label = 'sticky left-0 z-20 flex shrink-0 items-center bg-white';

  return (
    <section className="card" aria-label="Plan board">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 pb-2 pt-3">
        {/* always two lines high: the rows stay where they are while something is dragged */}
        <div className="min-h-10 min-w-0 flex-1 text-[13px] leading-5 text-slate-600">
          {day === null && conflicts.length > 0 ? (
            <p className="flex gap-2 font-medium text-rose-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="line-clamp-2">{conflicts[0].text}</span>
              {conflicts.length > 1 && (
                <button type="button" className="link shrink-0 self-start text-rose-800 hover:text-rose-900" onClick={(event) => show({ kind: 'rules' }, event.currentTarget, 'rules')}>All {conflicts.length} broken rules</button>
              )}
            </p>
          ) : day === null ? (
            <>Drag a run sideways to move it, up or down to change its product, by its edge to change its length.<br className="hidden sm:block" /> Click a run, a cleaning, a day or a product for its details.</>
          ) : (
            <>
              <strong className="font-semibold text-slate-900">{longDay(result.days[day].iso)}</strong>: {result.days[day].parts.map((p) => `${dispOf(p.grade, grades)} ${formatRounded(p.tons)} t`).join(' and ') || 'no output'}.{' '}
              {due!.orders.length ? `${plural(due!.orders.length, 'order')} to load, ${formatRounded(due!.onTime + due!.late)} t${due!.late ? ` (${formatRounded(due!.late)} t late)` : ''}.` : 'Nothing to load.'} {formatRounded(waiting)} t waiting.<br />
              {PAIRS.map((pair) => `${pair}: ${reactorWords(reactors[pair][day], limit).toLowerCase()}`).join('. ')}.
            </>
          )}
        </div>
        <Segmented<Zoom> label="Days on screen" value={zoom} onChange={setZoom} options={[{ id: 'plan', label: 'Whole plan' }, { id: 'month', label: 'Month' }, { id: 'weeks', label: '2 weeks' }]} />
      </div>

      <div className="px-4 pb-3">
        <div ref={scroller} className="overflow-x-auto overflow-y-hidden">
          <div
            ref={board}
            className="relative select-none"
            style={{ width: gutter + width }}
            onPointerMove={(event) => {
              const at = Math.floor((event.clientX - event.currentTarget.getBoundingClientRect().left - gutter) / dayW);
              const within = event.clientX - scroller.current!.getBoundingClientRect().left >= gutter;
              setDay(within && at >= 0 && at < count ? at : null);
            }}
            onPointerLeave={() => setDay(null)}
          >
            {/* weekends, months and the day under the pointer, behind everything */}
            <div className="pointer-events-none absolute bottom-0 top-11" style={{ left: gutter, width }} aria-hidden="true">
              {result.days.map((d, i) => (d.wknd ? <span key={d.iso} className="absolute inset-y-0 bg-slate-100/80" style={{ left: i * dayW, width: dayW }} /> : null))}
              {result.days.map((d, i) => (i > 0 && d.iso.endsWith('-01') ? <span key={d.iso} className="absolute inset-y-0 w-px bg-slate-400" style={{ left: i * dayW }} /> : null))}
              {day !== null && <span className="absolute inset-y-0 bg-ube-200/50" style={{ left: day * dayW, width: dayW }} />}
            </div>

            {/* the days: click one to open it */}
            <div className="relative h-11" style={{ marginLeft: gutter, width }}>
              {result.days.map((d, i) => (i === 0 || d.iso.endsWith('-01') ? <span key={d.iso} className="absolute top-0 whitespace-nowrap text-xs font-semibold text-slate-900" style={{ left: i * dayW + 2 }}>{formatMonth(d.iso)}</span> : null))}
              {result.days.map((d, i) => (
                <button
                  key={d.iso}
                  type="button"
                  data-day={i}
                  aria-label={longDay(d.iso)}
                  onClick={(event) => show({ kind: 'day', day: i }, event.currentTarget, 'day')}
                  className={`absolute bottom-0 h-6 rounded text-center tabular-nums hover:bg-slate-900 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-ube-600 ${dayW < 17 ? 'text-[10px]' : 'text-xs'} ${isMonday(d.iso) ? 'font-semibold text-slate-900' : d.wknd ? 'text-slate-400' : 'text-slate-600'} ${open?.what.kind === 'day' && open.what.day === i ? 'bg-slate-900 !text-white' : ''}`}
                  style={{ left: i * dayW, width: dayW }}
                >
                  {Number(d.iso.slice(8))}
                </button>
              ))}
            </div>

            <div className="relative">
              {views.map((view) => {
                const target = drag?.kind === 'move' && drag.grade === view.group;
                const shown = open && (open.what.kind === 'run' || open.what.kind === 'product') && focus.group === view.group;
                return (
                  <div key={view.group} data-row={view.group} className={`flex border-t border-slate-200 ${target ? 'bg-ube-100/70' : ''}`} style={{ height: ROW_H }}>
                    <div className={label} style={{ width: gutter }}>
                      <button
                        type="button"
                        aria-expanded={!!shown}
                        onClick={(event) => { focus.show(null, view.group); show({ kind: 'product' }, event.currentTarget, `product ${view.group}`); }}
                        className={`flex h-11 w-full items-center gap-2 rounded-lg pr-1 text-left hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ube-600 ${shown ? 'bg-slate-100' : ''}`}
                      >
                        <span className="h-8 w-1.5 shrink-0 rounded-full" style={{ background: gradeColor(view.group) }} aria-hidden="true" />
                        <span className="min-w-0">
                          <span className="block truncate text-[13px] font-semibold leading-4 text-slate-900">{dispOf(view.group, grades)}</span>
                          <span className="block truncate text-xs leading-4 tabular-nums text-slate-600">{view.orders.length ? `${view.onTime} of ${view.orders.length} on time` : 'No orders'}</span>
                        </span>
                      </button>
                    </div>
                    <div
                      className="relative"
                      style={{ width }}
                      onPointerMove={(event) => {
                        if (drag || open || event.pointerType === 'touch' || (event.target as HTMLElement).closest('.run')) { setGhost(null); return; }
                        setGhost({ group: view.group, day: Math.floor((event.clientX - event.currentTarget.getBoundingClientRect().left) / dayW) });
                      }}
                      onPointerLeave={() => setGhost(null)}
                      onClick={(event) => {
                        if ((event.target as HTMLElement).closest('.run')) return;
                        if (open) { close(); return; }
                        if (ghost?.group !== view.group) return;
                        setGhost(null);
                        focus.change(paintDays(draft, ghostStart, ghostStart + ghostDays - 1, view.group), ghostStart);
                      }}
                    >
                      {ghost?.group === view.group && (
                        <span className="pointer-events-none absolute flex items-center justify-center gap-1 overflow-hidden whitespace-nowrap rounded-lg border-2 border-dashed border-slate-500 bg-white/85 text-xs font-medium text-slate-800"
                          style={{ left: ghostStart * dayW, width: ghostDays * dayW, height: RUN_H, top: RUN_TOP }}>
                          <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />{ghostDays * dayW > 64 && `Make ${ghostDays} d`}
                        </span>
                      )}
                      <svg className="pointer-events-none absolute left-0" style={{ top: RUN_TOP + RUN_H + 2 }} width={width} height={WAIT_H} role="img" aria-label={`Days on which orders of ${dispOf(view.group, grades)} wait`}>
                        {view.waiting.map((v, i) => (v > 0 ? <rect key={i} x={i * dayW} width={dayW + 0.4} y={WAIT_H - Math.max(2, (v / mostWaiting) * WAIT_H)} height={Math.max(2, (v / mostWaiting) * WAIT_H)} fill={LATE} /> : null))}
                      </svg>
                    </div>
                  </div>
                );
              })}

              {/* the order of the runs: a line from each one to the next */}
              <svg className="pointer-events-none absolute left-0 top-0" style={{ left: gutter }} width={width} height={ROW_H * grades.length} aria-hidden="true">
                {changesOf(draft, rules).map((c, i) => {
                  const [a, b] = [rowOf[c.from], rowOf[c.to]];
                  if (a === b || a === undefined || b === undefined) return null;
                  const down = b > a;
                  const y1 = a * ROW_H + RUN_TOP + (down ? RUN_H : 0);
                  const y2 = b * ROW_H + RUN_TOP + (down ? 0 : RUN_H);
                  const x = c.day * dayW;
                  return <path key={i} d={`M${x} ${y1}V${y2}`} stroke={c.allowed ? '#94a3b8' : LATE} strokeWidth={c.allowed ? 1.5 : 2.5} />;
                })}
              </svg>

              {/* the runs, over the lines */}
              <div className="pointer-events-none absolute left-0 top-0" style={{ left: gutter, width }}>
                {draft.campaigns.map((run, i) => {
                  const held = drag?.kind === 'move' && drag.index === i;
                  const on = focus.campaign === i && open?.what.kind === 'run';
                  const w = run.days * dayW - 2;
                  const breaks = Array.from({ length: run.days }, (_, d) => starts[i] + d).some((d) => broken.has(d));
                  const name = dispOf(run.grade, grades);
                  return (
                    <div
                      key={i}
                      data-run={i}
                      role="button"
                      tabIndex={0}
                      aria-pressed={on}
                      aria-label={`${name}, ${dates(starts[i], run.days)}, ${plural(run.days, 'day')}${breaks ? ', breaks a plant rule' : ''}`}
                      className={`run pointer-events-auto ${on ? 'is-on' : ''} ${held ? 'is-held' : ''} ${breaks ? 'is-broken' : ''}`}
                      style={{
                        inset: 'auto', left: starts[i] * dayW + 1, top: (rowOf[run.grade] ?? 0) * ROW_H + RUN_TOP + 1, width: w, height: RUN_H,
                        background: gradeColor(run.grade), color: gradeInk(run.grade), transform: held ? `translateX(${drag.offset}px)` : undefined,
                      }}
                      onPointerDown={(event) => begin(event, { kind: 'move', index: i })}
                      onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); click({ kind: 'move', index: i }); } else focus.onKey(event, i); }}
                    >
                      {i > 0 && <span className="grip left-0" onPointerDown={(event) => begin(event, { kind: 'resize', index: i, edge: i - 1 })} />}
                      <span className="pointer-events-none flex h-full flex-col justify-center overflow-hidden whitespace-nowrap px-1.5 text-center text-xs tabular-nums leading-4">
                        <span className="font-semibold">{run.days}{w >= 28 ? ' d' : ''}{w >= 84 ? `, ${formatRounded(tons[i])} t` : ''}</span>
                        {w >= 118 && <span className="text-[11px] leading-[14px]">{dates(starts[i], run.days)}</span>}
                      </span>
                      {i < draft.campaigns.length - 1 && <span className="grip right-0" onPointerDown={(event) => begin(event, { kind: 'resize', index: i, edge: i })} />}
                    </div>
                  );
                })}
              </div>
            </div>

            {PAIRS.map((pair) => {
              const own = reactors[pair];
              const at = own[day ?? count - 1];
              return (
                <div key={pair} className="flex border-t border-slate-200 first:border-t-2" style={{ height: PAIR_H }}>
                  <div className={label} style={{ width: gutter }}>
                    <div className="pl-3.5">
                      <div className="text-[13px] font-semibold leading-4 text-slate-900">{pair}</div>
                      <div className="text-xs leading-4 tabular-nums text-slate-600">{at.status === 'clean' ? 'Cleaning' : `${at.to} of ${limit} days used`}</div>
                    </div>
                  </div>
                  <div className="relative" style={{ width }} onClick={close}>
                    <ReactorRow days={own} dayW={dayW} limit={limit} day={day} />
                    {draft.cleanings.map((c, index) => {
                      if (c.pair !== pair) return null;
                      const held = drag?.kind === 'clean' && drag.index === index;
                      const length = Math.min(cleaningDays, count - c.start);
                      const w = length * dayW;
                      return (
                        <div
                          key={index}
                          data-cleaning={index}
                          role="button"
                          tabIndex={0}
                          aria-label={`Cleaning of ${pair}, ${dates(c.start, length)}, after ${plural(own[c.start].from, 'day')} used`}
                          className={`cleaning-block ${held ? 'z-30 shadow-lg' : ''} ${open?.what.kind === 'cleaning' && open.what.pair === pair && open.what.nth === nthCleaning(index) ? 'is-on' : ''}`}
                          style={{ left: c.start * dayW + 1, width: w - 2, top: 5, bottom: 3, transform: held ? `translateX(${drag.offset}px)` : undefined }}
                          onPointerDown={(event) => begin(event, { kind: 'clean', index })}
                          onClick={(event) => event.stopPropagation()}
                          onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); click({ kind: 'clean', index }); } }}
                        >
                          <span className="pointer-events-none flex h-full flex-col items-center justify-center overflow-hidden whitespace-nowrap text-[11px] leading-[14px] text-slate-900">
                            {w >= 52 && <span className="rounded bg-white/90 px-1 font-semibold">Cleaning{w >= 84 ? `, ${length} d` : ''}</span>}
                            {w >= 112 && <span className="rounded bg-white/90 px-1">{dates(c.start, length)}</span>}
                            {w >= 112 && <span className="rounded bg-white/90 px-1">after {plural(own[c.start].from, 'day')} used</span>}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-slate-200 pt-2.5 text-xs text-slate-600">
          <Key color={LATE}>Orders waiting, up to {formatRounded(mostWaiting)} t</Key>
          <Key color="#94a3b8" line>Change to the next product</Key>
          <Key color={LATE} line>A change the plant does not allow</Key>
          <Key color="#64748b" dashed>{limit} days: clean before this</Key>
          <Key color="#f1f5f9">Weekend, no product change</Key>
        </div>
      </div>

      {open?.what.kind === 'run' && focus.campaign !== null && <RunLayer session={session} focus={focus} anchor={open.anchor} name={open.name} onClose={close} />}
      {(open?.what.kind === 'product' || (open?.what.kind === 'run' && focus.campaign === null)) && (
        <ProductLayer session={session} focus={focus} anchor={open.anchor} name={open.name} onClose={close} onRun={(index) => { focus.selectRun(index); setOpen({ ...open, what: { kind: 'run' } }); }} />
      )}
      {open?.what.kind === 'cleaning' && (
        <CleaningLayer key={open.name} session={session} pair={open.what.pair} nth={open.what.nth} days={reactors[open.what.pair]} anchor={open.anchor} name={open.name} onClose={close} />
      )}
      {open?.what.kind === 'day' && (
        <DayLayer session={session} day={open.what.day} reactors={reactors} anchor={open.anchor} name={open.name} onClose={close} onDay={(next) => setOpen({ ...open, what: { kind: 'day', day: next } })} />
      )}
      {open?.what.kind === 'rules' && (
        <Layer anchor={open.anchor} name={open.name} label="Broken rules" width={520} onClose={close} head={<h2 className="text-base font-semibold text-slate-900">{plural(conflicts.length, 'broken rule')}</h2>}>
          <ul className="space-y-2 text-[13px] leading-5 text-slate-800">
            {conflicts.map((c) => <li key={c.text} className="flex gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" aria-hidden="true" />{c.text}</li>)}
          </ul>
        </Layer>
      )}
      <HoverCard above hover={drag ? {
        x: drag.x, y: drag.y,
        content: (
          <>
            <DragImpact drag={drag} draft={draft} result={result} before={base} start={plan!.steps[plan!.at].result} economics={null} grades={grades} />
            {inHand && <WaitingSpark view={productView(result, inHand)} before={base && productView(base, inHand)} />}
          </>
        ),
      } : null} />
    </section>
  );
}
