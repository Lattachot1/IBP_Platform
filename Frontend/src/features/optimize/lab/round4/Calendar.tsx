import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { ChevronDown, ChevronUp, Pin, X } from 'lucide-react';

import { HoverCard, useHover } from '@/components/ui/HoverCard';
import { addDays, daysBetween, mondayOf } from '@/lib/dates';
import { formatRounded, formatShortDay, plural, signed } from '@/lib/format';

import { ChartHead, DueChart, DueKeys, Key, LATE, READY, StockChart, StockKeys, isMonday, useWidth } from '../../designs/charts';
import { beforeOf } from '../../designs/parts';
import { productView } from '../../designs/productView';
import { campaignTons, ordersByDueDay } from '../../gantt/timeline';
import { dispOf, gradeColor, gradeInk } from '../../grades';
import { campaignAt, campaignStarts, conflictDaysOf } from '../../manualPlan';
import type { PlanSession } from '../../PlanSession';
import { cleaningsOf, lowestStock } from '../facts';
import { Orders } from '../Orders';
import { useToday } from '../pick';
import { useFirstDay } from '../useChoices';
import { firstShare, reactorsOf, twoProducts } from '../reactors';
import { dates } from '../words';
import { AllCharts } from './AllProducts';
import { Aside } from './Aside';
import { DearMark, ProductChoices, Waiting, choiceLabel, isDear, mostOf, tintOf, useCoarse, usePanelTip, usePressDay } from './choices';
import { CarryTip, carried, useCarry, useRunKeys, type Tools } from './drags';
import { daysEdit, ownOf } from './edits';
import { ReactorRows } from './ReactorRows';
import { SidePanel } from './SidePanel';

import '../lab.css';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const GUTTER = 44;
/** with the names of the products in it */
const ALL_GUTTER = 68;
const WEEK_H = 90;
/** below this a day has no room for words */
const NARROW_DAY = 72;

/** a letter of the words on a bar, in px */
const LETTER = 6.4;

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

const dayUnder = (event: { clientX: number; clientY: number }): number | null => {
  for (const element of Array.from(document.elementsFromPoint(event.clientX, event.clientY))) {
    const at = (element as HTMLElement).dataset?.day;
    if (at !== undefined) return Number(at);
  }
  return null;
};

/** The plan as a calendar. Bars are moved and stretched like appointments; when a day has to be chosen, every day says what it does. */
export function Calendar({ session, tools }: { session: PlanSession; tools: Tools }) {
  const { plan, grades, productNames, origin, rules } = session;
  const { pick, planner, days: choice } = tools;
  const { result } = plan!;
  const today = useToday(session);
  const firstDay = useFirstDay(session);
  const coarse = useCoarse();
  const { waiting, press } = usePressDay(session, choice);
  const { hover, show, hide } = useHover();
  const tip = usePanelTip();
  const [charts, room] = useWidth<HTMLDivElement>(400);
  const [grid, gridWidth] = useWidth<HTMLDivElement>(700);
  const narrow = gridWidth / 7 < NARROW_DAY;
  const [day, setDay] = useState<number | null>(null);
  const [aim, setAim] = useState<number | null>(null);
  const [earlier, setEarlier] = useState(false);
  /** days marked by the planner, to make another product on them */
  const [marked, setMarked] = useState<{ from: number; to: number; plan: unknown } | null>(null);
  const [marking, setMarking] = useState(false);
  const anchor = useRef(0);
  const carry = useCarry(tools, () => { hide(); setMarked(null); });
  const onKey = useRunKeys(session, tools);
  const inHand = carried(session, tools);
  const choosing = choice.open;
  useEffect(() => { if (choosing) setMarked(null); else setAim(null); }, [choosing]);

  const draft = inHand?.draft ?? plan!.draft;
  const count = result.days.length;
  const starts = campaignStarts(draft);
  const tons = campaignTons(draft, result);
  const range = marked && marked.plan === plan!.draft ? marked : null;
  const run = inHand ? inHand.index : pick.cleaning || pick.overview || range ? null : pick.campaign;
  const busy = !!carry.pointer || !!inHand;

  const monday = mondayOf(result.start_date);
  const weeks = Array.from({ length: Math.ceil((daysBetween(monday, result.start_date) + count) / 7) }, (_, w) => daysBetween(result.start_date, addDays(monday, w * 7)));
  const thisWeek = today === null ? 0 : Math.max(0, weeks.findIndex((week) => today < week + 7));
  const shown = earlier ? weeks : weeks.slice(thisWeek);
  const due = ordersByDueDay(result);
  const broken = conflictDaysOf(result);
  const base = beforeOf(session);
  const view = productView(result, pick.group);
  const before = base && productView(base, pick.group);
  const chart = { result, view, before, axis: { gutter: GUTTER, dayW: Math.max(3, (room - GUTTER) / count) }, day, today, onDay: setDay, onHover: show, onLeave: hide, dates: true };
  const shownOrders = pick.all ? null : pick.group;
  const cleaningDays = rules?.cleaning_days ?? 7;
  const cleanings = cleaningsOf({ result, origin, rules });
  const nthOf = (c: (typeof cleanings)[number]) => cleanings.filter((other) => other.pair === c.pair).indexOf(c);
  const cleaningBars = cleanings.map((c) => {
    const nth = nthOf(c);
    const at = pick.cleaning?.pair === c.pair && pick.cleaning.nth === nth ? choice.hand.at : null;
    const first = at ?? c.from;
    return { ...c, nth, lifted: at !== null && !choice.hand.dropped, moving: at !== null && choice.hand.dropped, first, last: first === c.from ? c.to : Math.min(count, first + cleaningDays) - 1 };
  });

  // the reactors under the weeks, on the same days
  const RX_GUTTER = 60;
  const rowsFrom = earlier ? 0 : Math.max(0, weeks[thisWeek]);
  const rowsDay = Math.max(5, (gridWidth - 32 - RX_GUTTER) / (count - rowsFrom));

  const mark = (a: number, b: number) => setMarked({ from: Math.max(firstDay, Math.min(a, b)), to: Math.max(a, b), plan: plan!.draft });
  const inRange = (d: number) => !!range && d >= range.from && d <= range.to;

  /** move a bar: the day under the pointer minus the day it was taken by */
  function moveRun(event: ReactPointerEvent<HTMLElement>, index: number) {
    const taken = dayUnder(event) ?? starts[index];
    const first = starts[index];
    let at = taken;
    carry.take(event, { what: 'move', index }, (e) => { at = dayUnder(e) ?? at; return first + at - taken; });
  }
  function stretchRun(event: ReactPointerEvent<HTMLElement>, index: number) {
    const first = starts[index];
    let at = first + draft.campaigns[index].days - 1;
    carry.take(event, { what: 'length', index }, (e) => { at = dayUnder(e) ?? at; return at - first + 1; });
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
        <div>On {reactorsOf(result, d, d)}</div>
        {(p1 === 'clean' || p2 === 'clean') && <div>Cleaning of {p1 === 'clean' ? 'RX1-2' : 'RX3-4'}</div>}
      </>
    );
  };

  const most = choosing ? mostOf(choice) : 1;
  /** a day while a first day is being chosen: what it does stands in it */
  const dayToChoose = (d: number, key: string) => {
    const { iso } = result.days[d];
    const [outcome, now, already] = [choice.outcome(d), d === choice.now, choice.already(d)];
    const offered = choice.days.includes(d);
    const impossible = offered && !!outcome && !outcome.plan;
    const still = !offered || now || already;
    const dear = !still && isDear(session, choice.editOf(d), outcome);
    return (
      <button
        key={key} type="button" data-day={d} aria-disabled={still || impossible} aria-current={now ? 'date' : undefined}
        aria-label={now ? `${formatShortDay(iso)}, as it is now` : already ? `${formatShortDay(iso)}, already made` : offered ? choiceLabel(formatShortDay(iso), outcome, dear) : formatShortDay(iso)}
        aria-busy={waiting === d}
        onClick={() => { if (!still) press(d); }}
        onPointerMove={() => setAim(offered ? d : null)}
        onPointerLeave={() => setAim(null)}
        onFocus={() => setAim(offered ? d : null)}
        className={`relative border-b border-r border-slate-200/70 text-left last:border-r-0 focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ube-600 ${still || impossible ? 'cursor-not-allowed' : 'hover:shadow-[inset_0_0_0_2px_#0f172a]'} ${now ? 'shadow-[inset_0_0_0_2px_#0f172a]' : ''}`}
        style={{ background: !offered ? '#f8fafc' : outcome?.plan && !still ? tintOf(outcome.onTime, most) : impossible || already ? '#f1f5f9' : waiting === d ? '#e0effe' : '#ffffff' }}
      >
        <span className={`absolute left-1.5 top-1 rounded-full px-1.5 text-xs tabular-nums leading-[18px] ${d === today ? 'bg-ube-600 font-semibold text-white' : offered ? 'text-slate-700' : 'text-slate-500'}`}>{iso.endsWith('-01') || d === 0 ? formatShortDay(iso) : Number(iso.slice(8))}</span>
        {offered && (
          <span className={`absolute inset-x-1 bottom-1.5 truncate text-center tabular-nums ${still || impossible ? 'text-xs text-slate-700' : 'text-base font-semibold leading-5 text-slate-900'}`}>
            {now ? 'now' : already ? (narrow ? '' : 'made') : !outcome ? <Waiting /> : impossible ? (narrow ? 'no' : 'not possible') : signed(outcome.onTime)}{dear && <DearMark className="mb-1 ml-1 h-3.5 w-3.5" />}
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_440px] xl:grid-rows-[auto_1fr]">
      <section className="card min-w-0 overflow-hidden" aria-label="Calendar">
        {/* as high as in both cases: the days do not move under the pointer */}
        <div className={`min-h-[52px] items-center justify-between gap-x-6 gap-y-1 px-4 py-1.5 text-xs leading-4 ${choosing ? 'flex bg-ube-600 text-white' : 'flex flex-wrap text-slate-700'}`}>
          {choosing ? (
            <>
              <span className="text-[13px] leading-5"><strong className="font-semibold">{choice.title}: click its first day.</strong> The numbers are orders on time, more or fewer than now.</span>
              <button type="button" className="inline-flex shrink-0 items-center gap-1 rounded-md bg-white px-2.5 py-1 text-[13px] font-semibold text-slate-900 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white" onClick={choice.cancel}><X className="h-3.5 w-3.5" aria-hidden="true" />Cancel</button>
            </>
          ) : (
            <>
              <span>{coarse ? 'Tap a run or a cleaning for its details and to change it.' : 'Drag a bar to move it, pull its end to change its length. Drag over free days to give them another product.'}</span>
              <span className="flex gap-x-3"><Key color={READY}>tons to load</Key><Key color={LATE}>tons late</Key></span>
            </>
          )}
        </div>
        <div className="grid grid-cols-7 border-y border-slate-200 bg-slate-50 text-center text-xs font-medium leading-7 text-slate-700">
          {WEEKDAYS.map((d) => <span key={d}>{d}</span>)}
        </div>
        {thisWeek > 0 && (
          <button type="button" aria-expanded={earlier} onClick={() => setEarlier(!earlier)} className="flex w-full items-center gap-1.5 border-b border-slate-200 px-4 py-1.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ube-600">
            {earlier ? <ChevronUp className="h-4 w-4" aria-hidden="true" /> : <ChevronDown className="h-4 w-4" aria-hidden="true" />}{earlier ? 'Hide the weeks before this one' : `Show the weeks before this one, ${dates(result, 0, weeks[thisWeek] - 1)}`}
          </button>
        )}
        <div
          ref={grid}
          className="select-none"
          onPointerDown={(event) => {
            const at = dayUnder(event);
            if (event.button !== 0 || at === null || event.pointerType === 'touch' || choosing) return;
            event.preventDefault();
            anchor.current = at;
            setMarking(true);
            hide();
          }}
          onPointerMove={(event) => {
            const at = dayUnder(event);
            if (!marking || at === null || Math.max(at, anchor.current) < firstDay) return;
            if (at !== anchor.current || range) mark(anchor.current, at);
          }}
          onPointerUp={(event) => {
            if (!marking) return;
            setMarking(false);
            const at = dayUnder(event);
            if (at === anchor.current) { setMarked(null); pick.selectRun(campaignAt(draft, at)); }
            else if (at !== null && Math.max(at, anchor.current) < firstDay) pick.say({ text: 'These days are over. Mark days after today.' });
            else if (at !== null) pick.selectRun(campaignAt(draft, Math.max(firstDay, Math.min(anchor.current, at))));
          }}
          onPointerLeave={() => setMarking(false)}
        >
          {shown.map((week) => {
            const runPieces = piecesOf(week, draft.campaigns.map((c, i) => ({ from: starts[i], days: c.days })));
            const cleanPieces = piecesOf(week, cleaningBars.map((c) => ({ from: c.first, days: c.last - c.first + 1 })));
            const aimed = choosing && aim !== null ? piecesOf(week, [{ from: aim, days: Math.min(choice.length, count - aim) }]) : [];
            return (
              <div key={week} className="relative grid grid-cols-7" style={{ height: WEEK_H }}>
                {WEEKDAYS.map((name, i) => {
                  const d = week + i;
                  if (d < 0 || d >= count) return <span key={name} className="border-b border-r border-slate-100 bg-slate-50 last:border-r-0" />;
                  if (choosing) return dayToChoose(d, name);
                  const { iso, wknd } = result.days[d];
                  const load = due[d];
                  const total = load.onTime + load.late;
                  return (
                    <button
                      key={name} type="button" data-day={d}
                      aria-label={`${formatShortDay(iso)}${d === today ? ', today' : ''}: ${dispOf(draft.campaigns[campaignAt(draft, d)].grade, grades)}, ${plural(load.orders.length, 'order')} to load`}
                      aria-current={d === today ? 'date' : undefined}
                      onClick={(event) => {
                        if (event.detail === 0 || (event.nativeEvent as globalThis.PointerEvent).pointerType === 'touch') { setMarked(null); pick.selectRun(campaignAt(draft, d)); }
                      }}
                      onPointerMove={(event) => { if (!marking && !busy) show(event, dayTip(d)); }}
                      onPointerLeave={hide}
                      className={`relative border-b border-r border-slate-200/70 text-left last:border-r-0 focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ube-600 ${inRange(d) ? 'bg-ube-200/70' : wknd ? 'bg-slate-50' : 'bg-white'}`}
                    >
                      <span className={`absolute left-1.5 top-1 rounded-full px-1.5 text-xs tabular-nums leading-[18px] ${d === today ? 'bg-ube-600 font-semibold text-white' : iso.endsWith('-01') || d === 0 ? 'font-semibold text-slate-900' : today !== null && d < today ? 'text-slate-500' : 'text-slate-700'}`}>
                        {d === today && !narrow ? `Today, ${Number(iso.slice(8))}` : iso.endsWith('-01') || d === 0 ? formatShortDay(iso) : Number(iso.slice(8))}
                      </span>
                      {total > 0 && (
                        <span className={`absolute bottom-1 flex items-center text-xs tabular-nums leading-4 text-slate-700 ${narrow ? 'inset-x-0.5 justify-center gap-0.5' : 'left-2.5 right-1.5 gap-1.5'}`}>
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
                  const strong = pick.all || grade === pick.group;
                  const on = piece.key === run;
                  const set = ownOf({ draft, held: planner.held }, piece.key).length > 0;
                  const over = today === null ? 0 : Math.max(0, Math.min(1, (today - piece.from) / piece.days));
                  const color = strong ? gradeColor(grade) : `color-mix(in srgb, ${gradeColor(grade)} 26%, white)`;
                  const pale = `color-mix(in srgb, ${gradeColor(grade)} ${strong ? 55 : 12}%, white)`;
                  const [start, end] = [starts[piece.key], starts[piece.key] + days];
                  // on its first day the run before it may still be on
                  const share = piece.first && !inHand && piece.key > 0 ? firstShare(result.days[start].parts) : null;
                  const shared = share === null ? 0 : ((narrow ? Math.min(share, 0.4) : share) / piece.days) * 100;
                  const other = shared ? draft.campaigns[piece.key - 1].grade : '';
                  // the first part on show has the words, as many as there is room for
                  const leads = piece.from === Math.max(start, shown[0], 0);
                  const amount = inHand ? '' : `${formatRounded(tons[piece.key])} t`;
                  const room = (piece.days - (shared / 100) * piece.days) * (gridWidth / 7) - (set ? 40 : 24);
                  const words = [
                    ...(leads && !inHand ? [`, ${plural(days, 'day')}, ${amount} on ${reactorsOf(result, start, end - 1)}`, `, ${plural(days, 'day')}, ${amount}`, `, ${amount}`] : []),
                    ...(leads && inHand ? [`, ${plural(days, 'day')}`] : []),
                  ].find((text) => (dispOf(grade, grades).length + text.length) * LETTER <= room) ?? '';
                  return (
                    <div
                      key={`r${piece.key}`} role="button" tabIndex={piece.first && !choosing ? 0 : -1} aria-pressed={on}
                      aria-label={`${dispOf(grade, grades)}, ${dates(result, start, end - 1)}, ${plural(days, 'day')}${inHand ? '' : `, ${amount}`}${set ? ', set by you' : ''}`}
                      className={`bar ${on ? 'is-on' : ''} ${inHand?.index === piece.key ? `is-held ${inHand.waiting ? 'animate-pulse motion-reduce:animate-none' : ''}` : ''} ${choosing ? 'pointer-events-none' : ''}`}
                      style={{
                        ...placed(piece, week), top: 23, height: choosing ? 14 : 25, color: strong && !over ? gradeInk(grade) : '#0f172a',
                        background: over > 0 ? `linear-gradient(90deg, ${pale} ${over * 100}%, ${color} ${over * 100}%)` : color,
                        borderLeft: piece.first ? `4px solid ${gradeColor(shared ? other : grade)}` : undefined, ...(choosing ? { borderRadius: 3 } : {}), cursor: start < firstDay ? 'pointer' : undefined,
                      }}
                      onPointerDown={(event) => { if (event.pointerType !== 'touch') moveRun(event, piece.key); }}
                      onClick={(event) => { if ((event.nativeEvent as globalThis.PointerEvent).pointerType === 'touch') { setMarked(null); pick.selectRun(piece.key); } }}
                      onKeyDown={(event) => onKey(event, piece.key)}
                      onPointerMove={(event) => {
                        if (busy || marking) return;
                        event.stopPropagation();
                        show(event, (
                          <>
                            <div className="font-semibold text-slate-900">{dispOf(grade, grades)}, {plural(days, 'day')}</div>
                            <div>{dates(result, start, end - 1)}, {formatRounded(tons[piece.key])} t, on {reactorsOf(result, start, end - 1)}</div>
                            {[start, end].map((d) => { const words = twoProducts(result, grades, d); return words && <div key={d}>{words}</div>; })}
                            <div className="text-slate-700">{end < firstDay ? 'This run is over' : start < firstDay ? 'It has started: pull its end to change its length' : 'Drag it to move it, pull its end to change its length'}</div>
                            {set && <div>Set by you: later changes leave it alone</div>}
                          </>
                        ));
                      }}
                      onPointerLeave={hide}
                    >
                      {shared > 0 && <span className="pointer-events-none absolute inset-y-0 -left-1 border-r-2 border-white" style={{ width: `calc(${shared}% + 4px)`, background: pick.all || other === pick.group ? gradeColor(other) : `color-mix(in srgb, ${gradeColor(other)} 40%, white)` }} />}
                      <span className={`pointer-events-none block truncate px-2 text-xs font-semibold ${choosing ? 'text-[11px] leading-[14px]' : 'leading-[25px]'}`} style={shared ? { marginLeft: `${shared}%` } : undefined}>{dispOf(grade, grades)}{words}{set && piece.first && <Pin className="mb-0.5 ml-1 inline h-3 w-3" fill="currentColor" aria-hidden="true" />}</span>
                      {piece.last && piece.key < draft.campaigns.length - 1 && end >= firstDay && !choosing && <span className="bar-end" title="Pull to change the length" onPointerDown={(event) => stretchRun(event, piece.key)} />}
                    </div>
                  );
                })}

                {cleanPieces.map((piece) => {
                  const c = cleaningBars[piece.key];
                  const on = pick.cleaning?.pair === c.pair && pick.cleaning.nth === c.nth;
                  return (
                    <div
                      key={`c${piece.key}`} role="button" tabIndex={piece.first && !choosing ? 0 : -1} aria-pressed={on}
                      aria-label={`Cleaning of ${c.pair}, ${dates(result, c.from, c.to)}`}
                      className={`cleaning-block flex items-center !rounded-none ${on ? 'is-on' : ''} ${c.lifted ? 'z-30 shadow-lg' : ''} ${c.moving ? 'animate-pulse' : ''} ${choosing ? 'pointer-events-none' : ''}`}
                      style={{ ...placed(piece, week), top: choosing ? 40 : 50, height: choosing ? 13 : 16 }}
                      onPointerDown={(event) => { const taken = dayUnder(event) ?? c.from; let at = taken; carry.take(event, { what: 'clean', pair: c.pair, nth: c.nth }, (e) => { at = dayUnder(e) ?? at; return c.from + at - taken; }); }}
                      onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); pick.selectCleaning(c.pair, c.nth); } }}
                      onPointerMove={(event) => {
                        if (busy || marking) return;
                        event.stopPropagation();
                        show(event, <><div className="font-semibold text-slate-900">Cleaning of {c.pair}, {dates(result, c.from, c.to)}</div><div>After {plural(c.after, 'day')} of work{rules ? `, at most ${rules.max_age_days}` : ''}</div><div className="text-slate-700">{c.from < firstDay ? 'It has started already' : 'Drag it to another day, or click it to see what each day does'}</div></>);
                      }}
                      onPointerLeave={hide}
                    >
                      {(piece.first || piece.days > 1) && <span className={`pointer-events-none ml-1 min-w-0 truncate rounded bg-white/90 px-1 font-semibold text-slate-900 ${choosing ? 'text-[11px] leading-[11px]' : 'text-xs leading-[13px]'}`}>Cleaning {c.pair}{piece.days > (narrow ? 5 : 2) ? `, after ${c.after} days` : ''}</span>}
                    </div>
                  );
                })}
                {aimed.map((piece) => <span key="aim" className="pointer-events-none absolute z-20 border-2 border-dashed border-slate-900" style={{ ...placed(piece, week), top: 21, height: choice.what === 'clean' ? 34 : 18, background: choice.what === 'clean' ? 'transparent' : `color-mix(in srgb, ${gradeColor(pick.group)} 60%, transparent)` }} />)}
              </div>
            );
          })}
        </div>

        <div className="overflow-x-auto px-4 pb-3 pt-2.5">
          <h3 className="text-[13px] font-semibold text-slate-900">What each pair of reactors makes, and its days of work since the last cleaning</h3>
          <div className="relative h-5 text-xs tabular-nums leading-5 text-slate-700" style={{ marginLeft: RX_GUTTER, width: (count - rowsFrom) * rowsDay }} aria-hidden="true">
            {result.days.map((d, i) => (i >= rowsFrom && isMonday(d.iso) ? <span key={d.iso} className="absolute whitespace-nowrap" style={{ left: (i - rowsFrom) * rowsDay }}>{Number(d.iso.slice(8)) < 8 || i === rowsFrom ? formatShortDay(d.iso) : Number(d.iso.slice(8))}</span> : null))}
          </div>
          <div
            onPointerMove={(event) => { const at = rowsFrom + Math.floor((event.clientX - event.currentTarget.getBoundingClientRect().left - RX_GUTTER) / rowsDay); setDay(at >= rowsFrom && at < count ? at : null); }}
            onPointerLeave={() => setDay(null)}
          >
            <ReactorRows session={session} pick={pick} choice={choice} carry={carry} axis={{ gutter: RX_GUTTER, dayW: rowsDay, from: rowsFrom }} day={busy ? null : day} aim={choice.what === 'clean' ? aim : null} onHover={show} onLeave={hide} />
          </div>
        </div>
      </section>

      <Aside>
        {range ? (
          <>
            <header className="flex items-start justify-between gap-3 border-b border-slate-200 bg-ube-100 px-5 py-3.5" style={{ boxShadow: 'inset 5px 0 0 #0052a3' }}>
              <div>
                <h2 className="text-lg font-semibold leading-6 text-slate-900">{dates(result, range.from, range.to)}</h2>
                <p className="text-[13px] leading-5 text-slate-800">{plural(range.to - range.from + 1, 'day')}, now {Array.from(new Set(Array.from({ length: range.to - range.from + 1 }, (_, i) => dispOf(draft.campaigns[campaignAt(draft, range.from + i)].grade, grades)))).join(' and ')}</p>
              </div>
              <button type="button" className="icon-btn border-transparent bg-transparent" aria-label="Cancel" title="Cancel" onClick={() => setMarked(null)}><X className="h-4 w-4" /></button>
            </header>
            <div className="p-5">
              <ProductChoices
                session={session} pick={pick} planner={planner} title="Make on these days" onHover={tip.show} onLeave={tip.hide}
                options={Object.fromEntries(grades.filter((g) => Array.from({ length: range.to - range.from + 1 }, (_, i) => draft.campaigns[campaignAt(draft, range.from + i)].grade).some((grade) => grade !== g.id)).map((g) => [g.id, daysEdit(planner.ground, range.from, range.to, g.id)]))}
              />
            </div>
          </>
        ) : (
          <SidePanel
            session={session} tools={tools} grid={false} day={aim} onDay={setAim}
            extra={!choosing && (
              <div ref={charts} className="space-y-3">
                {pick.all ? (
                  <div>
                    <AllCharts session={session} pick={pick} heights={{ one: 200, each: 290 }} axis={{ gutter: ALL_GUTTER, dayW: Math.max(3, (room - ALL_GUTTER) / count) }} day={day} today={today} onDay={setDay} onHover={show} onLeave={hide} dates />
                  </div>
                ) : (
                  <>
                    <div>
                      <ChartHead title="In stock and orders waiting, tons"><StockKeys view={view} before={!!before} /></ChartHead>
                      <StockChart {...chart} dates={false} height={120} lowest={lowestStock(view, today ?? 0)} />
                    </div>
                    <div>
                      <ChartHead title="Orders to load each day, tons"><DueKeys /></ChartHead>
                      <DueChart {...chart} height={58} names={productNames} />
                    </div>
                  </>
                )}
              </div>
            )}
          />
        )}
      </Aside>
      <section className="card min-w-0 px-5 py-4" aria-label={pick.all ? 'Orders of all products' : 'Orders of the product'}><Orders key={shownOrders} session={session} group={shownOrders} most={6} wide /></section>
      <HoverCard above={busy} hover={carry.pointer ? { ...carry.pointer, content: <CarryTip session={session} what={carry.pointer.what} tools={tools} /> }
        : marking ? null : hover ?? tip.hover} />
    </div>
  );
}
