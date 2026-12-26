import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { ChevronDown, ChevronUp, Lock } from 'lucide-react';

import { HoverCard, useHover, type Hover } from '@/components/ui/HoverCard';
import { addDays, daysBetween, mondayOf } from '@/lib/dates';
import { formatRounded, formatShortDay, plural } from '@/lib/format';

import { dragRun } from '../../designs/board';
import { ChartHead, DueChart, DueKeys, Key, LATE, READY, StockChart, StockKeys, useWidth } from '../../designs/charts';
import { ProductChoice, beforeOf } from '../../designs/parts';
import { newRunDays, paintDays, productView } from '../../designs/productView';
import { usePreviewDrag } from '../../designs/usePreviewDrag';
import { DragImpact } from '../../gantt/DragImpact';
import { campaignTons, ordersByDueDay } from '../../gantt/timeline';
import { dispOf, gradeColor, gradeInk } from '../../grades';
import { campaignAt, campaignStarts, conflictDaysOf, horizonOf, moveCleaning } from '../../manualPlan';
import type { PlanSession } from '../../PlanSession';
import { cleaningsOf, isFixed, lowestStock } from '../facts';
import { Orders } from '../Orders';
import { useToday, withLength, type Pick } from '../pick';
import { dates } from '../words';
import { whyFixed } from './ReactorLanes';
import { SidePanel } from './SidePanel';

import '../lab.css';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const GUTTER = 44;
const WEEK_H = 90;
/** below this a day has no room for words */
const NARROW_DAY = 72;

interface Piece {
  key: number;
  from: number;
  days: number;
  first: boolean;
  last: boolean;
}

/** The parts of runs or cleanings that lie in one week. */
function piecesOf(week: number, spans: { from: number; days: number }[]): Piece[] {
  return spans.flatMap((span, key) => {
    const from = Math.max(span.from, week);
    const to = Math.min(span.from + span.days, week + 7);
    return from < to ? [{ key, from, days: to - from, first: from === span.from, last: to === span.from + span.days }] : [];
  });
}

const placed = (piece: Piece, week: number) => ({
  left: `calc(${((piece.from - week) / 7) * 100}% + ${piece.first ? 3 : 0}px)`,
  width: `calc(${(piece.days / 7) * 100}% - ${(piece.first ? 3 : 0) + (piece.last ? 3 : 0)}px)`,
  borderRadius: `${piece.first ? 7 : 0}px ${piece.last ? 7 : 0}px ${piece.last ? 7 : 0}px ${piece.first ? 7 : 0}px`,
});

/** The plan as a calendar. Bars are moved and stretched like appointments; cleanings have bars of their own. */
export function CalendarTwo({ session, focus: pick }: { session: PlanSession; focus: Pick }) {
  const { plan, grades, productNames, origin, rules, editor } = session;
  const { result } = plan!;
  const today = useToday(session);
  const { hover, show, hide } = useHover();
  const [charts, room] = useWidth<HTMLDivElement>(400);
  const [grid, gridWidth] = useWidth<HTMLDivElement>(700);
  const narrow = gridWidth / 7 < NARROW_DAY;
  const [day, setDay] = useState<number | null>(null);
  const [earlier, setEarlier] = useState(false);
  const [adding, setAdding] = useState(false);
  /** days marked by the planner, to make another product on them */
  const [marked, setMarked] = useState<{ from: number; to: number; plan: unknown } | null>(null);
  const [marking, setMarking] = useState(false);
  const [stuck, setStuck] = useState<Hover | null>(null);
  const anchor = useRef(0);
  useEffect(() => setAdding(false), [pick.group, pick.campaign, pick.cleaning]);

  const { held, begin } = usePreviewDrag<'move' | 'resize' | 'clean'>({
    draft: plan!.draft, editor, onDrop: (done, campaign) => { if (!pick.cleaning) pick.show(campaign, done.campaigns[campaign].grade); },
  });
  const draft = held?.draft ?? plan!.draft;
  const count = result.days.length;
  const starts = campaignStarts(draft);
  const tons = campaignTons(draft, result);
  const range = marked && marked.plan === plan!.draft ? marked : null;
  const run = pick.cleaning || range ? null : pick.campaign;

  const monday = mondayOf(result.start_date);
  const weeks = Array.from({ length: Math.ceil((daysBetween(monday, result.start_date) + count) / 7) }, (_, w) => daysBetween(result.start_date, addDays(monday, w * 7)));
  const thisWeek = today === null ? 0 : Math.max(0, weeks.findIndex((week) => today < week + 7));
  const shown = earlier ? weeks : weeks.slice(thisWeek);
  const due = ordersByDueDay(result);
  const broken = conflictDaysOf(result);
  const base = beforeOf(session);
  const view = productView(result, pick.group);
  const before = base && productView(base, pick.group);
  const axis = { gutter: GUTTER, dayW: Math.max(3, (room - GUTTER) / count) };
  const chart = { result, view, before, axis, day, today, onDay: setDay, onHover: show, onLeave: hide, dates: true };
  const cleaningDays = rules?.cleaning_days ?? 7;
  const cleanings = cleaningsOf({ result, origin, rules });
  const cleaningBars = held?.what === 'clean'
    ? held.draft.cleanings.map((c, i) => ({ pair: c.pair, from: c.start, to: Math.min(count, c.start + cleaningDays) - 1, held: i === held.index }))
    : cleanings.map((c) => ({ pair: c.pair, from: c.from, to: c.to, held: false }));

  const dayUnder = (event: { clientX: number; clientY: number }): number | null => {
    for (const element of Array.from(document.elementsFromPoint(event.clientX, event.clientY))) {
      const at = (element as HTMLElement).dataset?.day;
      if (at !== undefined) return Number(at);
    }
    return null;
  };
  const mark = (a: number, b: number) => setMarked({ from: Math.min(a, b), to: Math.max(a, b), plan: plan!.draft });
  const inRange = (d: number) => !!range && d >= range.from && d <= range.to;

  /** move a bar: the day under the pointer minus the day it was taken by */
  function moveRun(event: ReactPointerEvent<HTMLElement>, index: number) {
    const own = plan!.draft;
    const taken = dayUnder(event) ?? starts[index];
    let at = taken;
    setMarked(null);
    hide();
    begin(event, 'move', index, (e) => {
      at = dayUnder(e) ?? at;
      return dragRun(own, index, at - taken, own.campaigns[index].grade);
    }, () => pick.selectRun(index));
  }

  function stretchRun(event: ReactPointerEvent<HTMLElement>, index: number) {
    const own = plan!.draft;
    const from = campaignStarts(own)[index];
    let at = from + own.campaigns[index].days - 1;
    setMarked(null);
    hide();
    pick.selectRun(index);
    begin(event, 'resize', index, (e) => {
      at = dayUnder(e) ?? at;
      return { draft: withLength(own, index, Math.max(1, at - from + 1), pick.shift), index };
    });
  }

  function moveClean(event: ReactPointerEvent<HTMLElement>, cleaning: (typeof cleanings)[number]) {
    const own = plan!.draft;
    const nth = cleanings.filter((c) => c.pair === cleaning.pair).indexOf(cleaning);
    const index = own.cleanings.findIndex((c) => c.pair === cleaning.pair && c.start === cleaning.from);
    setMarked(null);
    hide();
    pick.selectCleaning(cleaning.pair, nth);
    if (index < 0 || isFixed(cleaning, result, rules)) {
      event.preventDefault();
      event.stopPropagation();
      const [x, y] = [event.clientX, event.clientY];
      const onMove = (e: PointerEvent) => {
        if (Math.hypot(e.clientX - x, e.clientY - y) > 4) setStuck({ x: e.clientX, y: e.clientY, content: <><div className="font-semibold text-slate-900">This cleaning cannot be moved by itself</div><div>{whyFixed(session, cleaning.pair, cleaning.from)}</div></> });
      };
      const onUp = () => { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); setStuck(null); };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      return;
    }
    const taken = dayUnder(event) ?? cleaning.from;
    let at = taken;
    begin(event, 'clean', index, (e) => {
      at = dayUnder(e) ?? at;
      return { draft: moveCleaning(own, index, cleaning.from + at - taken, horizonOf(own)), index };
    });
  }

  const dayTip = (d: number) => {
    const { parts, chg, p1, p2, iso } = result.days[d];
    const load = due[d];
    return (
      <>
        <div className="font-semibold text-slate-900">{formatShortDay(iso)}{d === today ? ', today' : ''}</div>
        {chg && parts.length > 1
          ? <div>Changes from {dispOf(parts[0].grade, grades)} to {dispOf(parts[1].grade, grades)}: {formatRounded(parts[0].tons)} t and {formatRounded(parts[1].tons)} t</div>
          : parts.map((p) => <div key={p.grade}>Makes {formatRounded(p.tons)} t of {dispOf(p.grade, grades)}</div>)}
        <div>{load.orders.length ? `${plural(load.orders.length, 'order')} to load, ${formatRounded(load.onTime + load.late)} t${load.late ? `, ${formatRounded(load.late)} t of it late` : ''}` : 'Nothing to load'}</div>
        {(p1 === 'clean' || p2 === 'clean') && <div>Cleaning of {p1 === 'clean' ? 'RX1-2' : 'RX3-4'}</div>}
      </>
    );
  };

  const newDays = newRunDays(rules, pick.group);
  const past = thisWeek > 0 ? dates(result, 0, weeks[thisWeek] - 1) : '';

  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_440px] xl:grid-rows-[auto_1fr]">
      <section className="card min-w-0 overflow-hidden" aria-label="Calendar">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-2.5 text-xs leading-4 text-slate-600">
          <span>{adding
            ? <strong className="font-semibold text-ube-700">Click the first day of the new {dispOf(pick.group, grades)} run, {plural(newDays, 'day')} long</strong>
            : 'Drag a bar to move it. Pull its end to change its length. Drag over empty days to pick another product.'}</span>
          <span className="flex gap-x-3"><Key color={READY}>tons to load</Key><Key color={LATE}>tons late</Key></span>
        </div>
        <div className="grid grid-cols-7 border-y border-slate-200 bg-slate-50 text-center text-xs font-medium leading-7 text-slate-600">
          {WEEKDAYS.map((d) => <span key={d}>{d}</span>)}
        </div>
        {thisWeek > 0 && (
          <button type="button" aria-expanded={earlier} onClick={() => setEarlier(!earlier)} className="flex w-full items-center gap-1.5 border-b border-slate-200 px-4 py-1.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ube-600">
            {earlier ? <ChevronUp className="h-4 w-4" aria-hidden="true" /> : <ChevronDown className="h-4 w-4" aria-hidden="true" />}{earlier ? 'Hide the weeks before this one' : `Show the weeks before this one, ${past}`}
          </button>
        )}
        <div
          ref={grid}
          className="select-none"
          onPointerDown={(event) => {
            const at = dayUnder(event);
            if (event.button !== 0 || at === null || event.pointerType === 'touch' || adding) return;
            event.preventDefault();
            anchor.current = at;
            setMarking(true);
            hide();
          }}
          onPointerMove={(event) => {
            const at = dayUnder(event);
            if (!marking || at === null) return;
            if (at !== anchor.current || range) mark(anchor.current, at);
          }}
          onPointerUp={(event) => {
            if (!marking) return;
            setMarking(false);
            const at = dayUnder(event);
            if (at === anchor.current) { setMarked(null); pick.selectRun(campaignAt(draft, at)); }
            else if (at !== null) pick.selectRun(campaignAt(draft, Math.min(anchor.current, at)));
          }}
          onPointerLeave={() => setMarking(false)}
        >
          {shown.map((week) => {
            const runPieces = piecesOf(week, draft.campaigns.map((c, i) => ({ from: starts[i], days: c.days })));
            const cleanPieces = piecesOf(week, cleaningBars.map((c) => ({ from: c.from, days: c.to - c.from + 1 })));
            return (
              <div key={week} className="relative grid grid-cols-7" style={{ height: WEEK_H }}>
                {WEEKDAYS.map((name, i) => {
                  const d = week + i;
                  if (d < 0 || d >= count) return <span key={name} className="border-b border-r border-slate-100 bg-slate-50 last:border-r-0" />;
                  const { iso, wknd } = result.days[d];
                  const load = due[d];
                  const total = load.onTime + load.late;
                  return (
                    <button
                      key={name}
                      type="button"
                      data-day={d}
                      aria-label={`${formatShortDay(iso)}${d === today ? ', today' : ''}: ${dispOf(draft.campaigns[campaignAt(draft, d)].grade, grades)}, ${plural(load.orders.length, 'order')} to load`}
                      aria-current={d === today ? 'date' : undefined}
                      onClick={(event) => {
                        if (adding) { setAdding(false); pick.change(paintDays(draft, Math.min(d, count - newDays), Math.min(d, count - newDays) + newDays - 1, pick.group), Math.min(d, count - newDays)); return; }
                        if (event.detail === 0 || (event.nativeEvent as globalThis.PointerEvent).pointerType === 'touch') { setMarked(null); pick.selectRun(campaignAt(draft, d)); }
                      }}
                      onPointerMove={(event) => { if (!marking && !held && !stuck) show(event, dayTip(d)); }}
                      onPointerLeave={hide}
                      className={`relative border-b border-r border-slate-200/70 text-left last:border-r-0 focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ube-600 ${inRange(d) ? 'bg-ube-200/70' : adding ? 'hover:bg-ube-100' : wknd ? 'bg-slate-50' : 'bg-white'}`}
                    >
                      <span className={`absolute left-1.5 top-1 rounded-full px-1.5 text-xs tabular-nums leading-[18px] ${d === today ? 'bg-ube-600 font-semibold text-white' : iso.endsWith('-01') || d === 0 ? 'font-semibold text-slate-900' : today !== null && d < today ? 'text-slate-400' : 'text-slate-700'}`}>
                        {d === today && !narrow ? `Today, ${Number(iso.slice(8))}` : iso.endsWith('-01') || d === 0 ? formatShortDay(iso) : Number(iso.slice(8))}
                      </span>
                      {total > 0 && (
                        <span className={`absolute bottom-1 flex items-center text-[11px] tabular-nums leading-4 text-slate-600 ${narrow ? 'inset-x-0.5 justify-center gap-0.5' : 'left-2.5 right-1.5 gap-1.5'}`}>
                          <span className={`shrink-0 rounded-full ${narrow ? 'h-1.5 w-1.5' : 'h-2 w-2'}`} style={{ background: load.late ? LATE : READY }} aria-hidden="true" />
                          {load.late > 0 ? <span className="truncate font-medium text-rose-700">{formatRounded(load.late)}{narrow ? '' : ' t late'}</span> : <span className="truncate">{formatRounded(total)}{narrow ? '' : ' t'}</span>}
                        </span>
                      )}
                      {broken.has(d) && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-red-600" title="Breaks a plant rule" />}
                    </button>
                  );
                })}

                {runPieces.map((piece) => {
                  const { grade, days } = draft.campaigns[piece.key];
                  const strong = grade === pick.group;
                  const on = piece.key === run;
                  const over = today === null ? 0 : Math.max(0, Math.min(1, (today - piece.from) / piece.days));
                  const color = strong ? gradeColor(grade) : `color-mix(in srgb, ${gradeColor(grade)} 26%, white)`;
                  const pale = `color-mix(in srgb, ${gradeColor(grade)} ${strong ? 55 : 12}%, white)`;
                  return (
                    <div
                      key={`r${piece.key}`}
                      role="button"
                      tabIndex={piece.first ? 0 : -1}
                      aria-pressed={on}
                      aria-label={`${dispOf(grade, grades)}, ${dates(result, starts[piece.key], starts[piece.key] + days - 1)}`}
                      className={`bar ${on ? 'is-on' : ''} ${held && held.what !== 'clean' && held.index === piece.key ? 'is-held' : ''}`}
                      style={{
                        ...placed(piece, week), top: 23, height: 25, color: strong && !over ? gradeInk(grade) : '#0f172a',
                        background: over > 0 ? `linear-gradient(90deg, ${pale} ${over * 100}%, ${color} ${over * 100}%)` : color,
                        borderLeft: piece.first ? `4px solid ${gradeColor(grade)}` : undefined,
                      }}
                      onPointerDown={(event) => { if (!adding && event.pointerType !== 'touch') moveRun(event, piece.key); }}
                      onClick={() => { if (!adding) { setMarked(null); pick.selectRun(piece.key); } }}
                      onKeyDown={(event) => pick.onKey(event, piece.key)}
                      onPointerMove={(event) => {
                        if (held || marking) return;
                        event.stopPropagation();
                        show(event, <><div className="font-semibold text-slate-900">{dispOf(grade, grades)}, {plural(days, 'day')}</div><div>{dates(result, starts[piece.key], starts[piece.key] + days - 1)}, {formatRounded(tons[piece.key])} t</div><div className="text-slate-500">Drag to move it, pull its end to change its length</div></>);
                      }}
                      onPointerLeave={hide}
                    >
                      <span className="pointer-events-none block truncate px-2 text-xs font-semibold leading-[25px]">{dispOf(grade, grades)}{piece.first && piece.days > (narrow ? 2 : 1) ? `, ${days} days` : ''}</span>
                      {piece.last && piece.key < draft.campaigns.length - 1 && <span className="bar-end" title="Pull to change the length" onPointerDown={(event) => stretchRun(event, piece.key)} />}
                    </div>
                  );
                })}

                {cleanPieces.map((piece) => {
                  const c = cleaningBars[piece.key];
                  const fact = cleanings.find((x) => x.pair === c.pair && x.from === c.from);
                  const fixed = !!fact && isFixed(fact, result, rules);
                  const nth = cleanings.filter((x) => x.pair === c.pair && x.from < c.from).length;
                  const on = pick.cleaning?.pair === c.pair && pick.cleaning.nth === nth;
                  return (
                    <div
                      key={`c${piece.key}`}
                      role="button"
                      tabIndex={piece.first ? 0 : -1}
                      aria-pressed={on}
                      aria-label={`Cleaning of ${c.pair}, ${dates(result, c.from, c.to)}`}
                      className={`cleaning-block flex items-center !rounded-none ${on ? 'is-on' : ''} ${fixed ? 'is-fixed' : ''} ${c.held ? 'z-30 shadow-lg' : ''}`}
                      style={{ ...placed(piece, week), top: 50, height: 16 }}
                      onPointerDown={(event) => { if (fact && !adding) moveClean(event, fact); }}
                      onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); pick.selectCleaning(c.pair, nth); } }}
                      onPointerMove={(event) => {
                        if (held || marking || stuck) return;
                        event.stopPropagation();
                        show(event, <><div className="font-semibold text-slate-900">Cleaning of {c.pair}, {dates(result, c.from, c.to)}</div>{fact && <div>After {plural(fact.after, 'day')} of work{rules ? `, at most ${rules.max_age_days}` : ''}</div>}<div className="text-slate-500">{fixed ? 'Fixed: it follows the VCR products. Click for more' : 'Drag to move it, click for more'}</div></>);
                      }}
                      onPointerLeave={hide}
                    >
                      {(piece.first || piece.days > 1) && <span className="pointer-events-none ml-1 inline-flex min-w-0 items-center gap-1 truncate rounded bg-white/90 px-1 text-[11px] font-semibold leading-[13px] text-slate-900">Cleaning {c.pair}{fact && piece.days > (narrow ? 5 : 2) ? `, after ${fact.after} days` : ''}{fixed && <Lock className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />}</span>}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </section>

      <aside className="card min-w-0 overflow-hidden xl:sticky xl:top-4 xl:col-start-2 xl:row-span-2 xl:row-start-1" aria-label="Details">
        {range ? (
          <>
            <header className="border-b border-slate-200 bg-ube-100 px-5 py-3.5" style={{ boxShadow: 'inset 5px 0 0 #0052a3' }}>
              <h2 className="text-lg font-semibold leading-6 text-slate-900">{dates(result, range.from, range.to)}</h2>
              <p className="text-[13px] leading-5 text-slate-800">{plural(range.to - range.from + 1, 'day')}, now {Array.from(new Set(Array.from({ length: range.to - range.from + 1 }, (_, i) => dispOf(draft.campaigns[campaignAt(draft, range.from + i)].grade, grades)))).join(' and ')}</p>
            </header>
            <div className="p-5">
              <h3 className="text-[13px] font-semibold text-slate-900">Make on these days</h3>
              <p className="mb-2 text-xs text-slate-600">Orders on time, more or fewer than now. A triangle breaks a plant rule.</p>
              <ProductChoice session={session} current={null} options={grades.map((g) => ({ grade: g.id, draft: paintDays(plan!.draft, range.from, range.to, g.id) }))}
                onPick={(next) => { const { from } = range; setMarked(null); pick.change(next, from); }} />
              <button type="button" className="btn btn-sm mt-3" onClick={() => setMarked(null)}>Cancel</button>
            </div>
          </>
        ) : (
          <SidePanel
            session={session} pick={pick} adding={adding} onAdd={() => setAdding(!adding)}
            extra={(
              <div ref={charts} className="space-y-3">
                <div>
                  <ChartHead title="In stock and orders waiting, tons"><StockKeys view={view} before={!!before} /></ChartHead>
                  <StockChart {...chart} dates={false} height={120} lowest={lowestStock(view, today ?? 0)} />
                </div>
                <div>
                  <ChartHead title="Orders to load each day, tons"><DueKeys /></ChartHead>
                  <DueChart {...chart} height={58} names={productNames} />
                </div>
              </div>
            )}
          />
        )}
      </aside>
      <section className="card min-w-0 px-5 py-4" aria-label="Orders of the product"><Orders key={pick.group} session={session} group={pick.group} most={6} wide /></section>
      <HoverCard above={!!held || !!stuck} hover={stuck ?? (held ? {
        x: held.x, y: held.y,
        content: <DragImpact drag={{ kind: held.what, index: held.index, offset: 0, x: held.x, y: held.y }} draft={held.draft} result={result} before={base} start={plan!.steps[plan!.at].result} economics={null} grades={grades} />,
      } : marking ? null : hover)} />
    </div>
  );
}
