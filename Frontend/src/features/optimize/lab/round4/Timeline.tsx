import { useEffect, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Pin } from 'lucide-react';

import { HoverCard, useHover } from '@/components/ui/HoverCard';
import { daysBetween, mondayOf } from '@/lib/dates';
import { formatMonth, formatRounded, plural } from '@/lib/format';

import { ChartHead, DueChart, DueKeys, StockChart, StockKeys, isMonday, useWidth } from '../../designs/charts';
import { beforeOf } from '../../designs/parts';
import { productView } from '../../designs/productView';
import { campaignTons } from '../../gantt/timeline';
import { dispOf, gradeColor, gradeInk } from '../../grades';
import { campaignStarts, conflictDaysOf } from '../../manualPlan';
import type { PlanSession } from '../../PlanSession';
import { lowestStock } from '../facts';
import { Orders } from '../Orders';
import { useToday } from '../pick';
import { useFirstDay } from '../useChoices';
import { firstShare, reactorsOf, twoProducts } from '../reactors';
import { dates } from '../words';
import { AllCharts } from './AllProducts';
import { Aside } from './Aside';
import { MiniPlan, useCoarse } from './choices';
import { CarryTip, carried, useCarry, useRunKeys, type Tools } from './drags';
import { ownOf } from './edits';
import { ReactorRows } from './ReactorRows';
import { SidePanel } from './SidePanel';

import '../lab.css';

const NARROWEST_DAY = 11;
const GUTTER = 68;
const LANE_H = 92;
/** the plan before the changes, under the lane */
const WAS_H = 7;
/** the product that is still made on the first day of a run, in the corner of it */
const LEAST_TAB = 10;
/** a letter of the name in a run, in px */
const LETTER = 7.8;
/** and one of the small letters that a short run takes to keep its name flat */
const SMALL_LETTER = 6.7;
/** a digit of the tons */
const DIGIT = 6;
/** '1,234 t' in small letters, in px: the comma, the space and the t are narrow */
const widthOf = (amount: string) => Array.from(amount).reduce((sum, c) => sum + (/\d/.test(c) ? DIGIT : 3.4), 0);
/** what a narrow run has over its upright words: its days */
const UPRIGHT_HEAD = 20;

/** The plan on one line from this week on, the charts of the chosen product, or of all of them, on the same days under it, and its controls beside it. */
export function Timeline({ session, tools }: { session: PlanSession; tools: Tools }) {
  const { plan, grades, productNames } = session;
  const { pick, planner, days: choice } = tools;
  const { result } = plan!;
  const today = useToday(session);
  const firstDay = useFirstDay(session);
  const [box, room] = useWidth<HTMLDivElement>();
  /** under the pointer, on the time line and in the small calendar */
  const [day, setDay] = useState<number | null>(null);
  const [aim, setAim] = useState<number | null>(null);
  const [whole, setWhole] = useState(false);
  const { hover, show, hide } = useHover();
  const carry = useCarry(tools, hide);
  const onKey = useRunKeys(session, tools);
  const inHand = carried(session, tools);
  useEffect(() => { if (!choice.open) setAim(null); }, [choice.open]);

  const count = result.days.length;
  const thisWeek = today === null ? 0 : Math.max(0, daysBetween(result.start_date, mondayOf(result.days[today].iso)));
  const from = whole ? 0 : thisWeek;
  const dayW = Math.max(NARROWEST_DAY, (room - GUTTER) / (count - from));
  const width = (count - from) * dayW;
  const x = (d: number) => (d - from) * dayW;
  const axis = { gutter: GUTTER, dayW, from };

  const draft = inHand?.draft ?? plan!.draft;
  const starts = campaignStarts(draft);
  const tons = campaignTons(draft, result);
  const broken = conflictDaysOf(result);
  const base = beforeOf(session);
  const was = plan!.at > 0 ? plan!.steps[0].draft : null;
  const views = grades.map((g) => productView(result, g.id));
  const view = views[Math.max(0, grades.findIndex((g) => g.id === pick.group))];
  const before = base && productView(base, view.group);
  const pointer = { axis, day, bare: true, onDay: setDay, onHover: show, onLeave: hide };
  const chart = { ...pointer, result, view, before };
  const shownOrders = pick.all ? null : view.group;
  const hint = useCoarse() ? 'Tap a run or a cleaning for its details and to change it.' : 'Drag a run or a cleaning to move it. Pull the right edge of a run to change its length. Click for details.';
  const every = dayW >= 17;
  const months = result.days.flatMap(({ iso }, i) => {
    if (i < from || (i > from && !iso.endsWith('-01'))) return [];
    // the word "Today" has its place, the month steps aside
    const close = today !== null && (today - i) * dayW > -22 && (today - i) * dayW < 74;
    return [{ iso, left: close ? x(today + 0.5) + 24 : x(i) + 2 }];
  });
  const busy = !!carry.pointer || !!inHand;

  const moveRun = (event: ReactPointerEvent<HTMLElement>, index: number) =>
    carry.take(event, { what: 'move', index }, (_, dx) => starts[index] + Math.round(dx / dayW));
  const pullEnd = (event: ReactPointerEvent<HTMLElement>, index: number) =>
    carry.take(event, { what: 'length', index }, (_, dx) => plan!.draft.campaigns[index].days + Math.round(dx / dayW));

  const blocks = draft.campaigns.map((run, i) => {
    const end = starts[i] + run.days;
    if (end <= from) return null;
    const name = dispOf(run.grade, grades);
    const [left, right] = [x(Math.max(starts[i], from)), x(end)];
    // on its first day the run before it may still be on
    const shared = inHand || starts[i] < from ? null : firstShare(result.days[starts[i]].parts);
    const w = right - left - 2;
    const mine = inHand?.index === i;
    const on = inHand ? mine : pick.campaign === i && !pick.cleaning && !pick.overview;
    const set = ownOf({ draft, held: planner.held }, i).length > 0;
    const shown = pick.all || run.grade === view.group;
    const breaks = Array.from({ length: run.days }, (_, d) => starts[i] + d).some((d) => broken.has(d));
    const period = dates(result, starts[i], end - 1);
    const tight = w < name.length * LETTER + 16;
    const upright = w < name.length * SMALL_LETTER + 9;
    const amount = inHand ? '' : `${formatRounded(tons[i])} t`;
    // a narrow run has its tons under its days, and a very narrow one beside its name
    const amountFits = amount !== '' && w >= widthOf(amount) + 5;
    const pinOnTop = set && upright && w >= 30;
    const upLeft = LANE_H - UPRIGHT_HEAD - (set && !pinOnTop ? 16 : 0);
    const amountUp = amount !== '' && !amountFits && upLeft >= (name.length + 1) * DIGIT + widthOf(amount);
    // the days that are over are paler
    const over = today === null ? 0 : Math.max(0, Math.min(1, (x(today) - left) / (right - left)));
    const color = shown ? gradeColor(run.grade) : `color-mix(in srgb, ${gradeColor(run.grade)} 26%, white)`;
    const pale = `color-mix(in srgb, ${gradeColor(run.grade)} ${shown ? 55 : 12}%, white)`;
    return (
      <div
        key={i} role="button" tabIndex={0} aria-pressed={on}
        aria-label={`${name}, ${period}, ${plural(run.days, 'day')}${inHand ? '' : `, ${amount}`}${breaks ? ', breaks a plant rule' : ''}${set ? ', set by you' : ''}`}
        className={`run ${on ? 'is-on' : ''} ${mine ? 'is-held' : ''} ${mine && inHand!.waiting ? 'animate-pulse motion-reduce:animate-none' : ''} ${breaks ? 'is-broken' : ''} ${choice.open && !on ? 'opacity-60' : ''}`}
        style={{
          left: left + 1, width: w, background: over > 0 ? `linear-gradient(90deg, ${pale} ${over * 100}%, ${color} ${over * 100}%)` : color,
          color: shown && !over ? gradeInk(run.grade) : '#0f172a', borderLeft: `${w < 18 ? 2 : 4}px solid ${gradeColor(run.grade)}`,
          cursor: starts[i] < firstDay ? 'pointer' : undefined,
        }}
        onPointerDown={(event) => moveRun(event, i)}
        onKeyDown={(event) => onKey(event, i)}
        onPointerMove={(event) => {
          if (busy) return;
          show(event, (
            <>
              <div className="font-semibold text-slate-900">{name}, {plural(run.days, 'day')}</div>
              <div>{period}{!inHand && `, ${formatRounded(tons[i])} t, on ${reactorsOf(result, starts[i], end - 1)}`}</div>
              {!inHand && [starts[i], end].map((d) => { const words = twoProducts(result, grades, d); return words && <div key={d}>{words}</div>; })}
              <div className="text-slate-700">{end < firstDay ? 'This run is over' : starts[i] < firstDay ? 'It has started: pull its right edge to change its length' : 'Drag it to move it, pull its right edge to change its length'}</div>
              {set && <div className="text-slate-700">Set by you: later changes leave it alone</div>}
            </>
          ));
        }}
        onPointerLeave={hide}
      >
        {upright ? (
          <span className={`pointer-events-none flex h-full flex-col items-center overflow-hidden pt-1 ${set && !pinOnTop ? 'pb-4' : ''} ${w < 18 || amountUp || upLeft - 14 < name.length * SMALL_LETTER ? 'text-[11px]' : 'text-xs'}`}>
            <span className="whitespace-nowrap font-medium tabular-nums leading-[14px]">{run.days}{w >= 28 ? ' d' : ''}{pinOnTop && <Pin className="mb-0.5 ml-0.5 inline h-2.5 w-2.5" fill="currentColor" aria-hidden="true" />}</span>
            {amountFits && <span className="whitespace-nowrap text-[11px] tabular-nums leading-[14px]">{amount}</span>}
            <span className="upright min-h-0 flex-1 font-semibold leading-none">{name}{amountUp && <span className="font-medium tabular-nums"> {amount}</span>}</span>
          </span>
        ) : (
          <span className={`pointer-events-none flex h-full flex-col justify-center overflow-hidden whitespace-nowrap leading-[18px] ${tight ? 'pl-1' : 'pl-2.5 pr-1'}`}>
            <span className={`font-semibold ${tight ? 'text-[11px]' : 'text-[13px]'}`}>{name}</span>
            <span className="text-xs tabular-nums">{tight ? `${run.days} d` : plural(run.days, 'day')}</span>
            {amountFits && <span className="text-xs tabular-nums">{amount}</span>}
          </span>
        )}
        {shared !== null && i > 0 && dayW >= 14 && (
          <span className="pointer-events-none absolute bottom-0 left-0 h-4 rounded-tr-[5px] border-r-2 border-t-2 border-white" style={{ width: Math.max(LEAST_TAB, shared * dayW), marginLeft: w < 18 ? -2 : -4, background: pick.all || draft.campaigns[i - 1].grade === view.group ? gradeColor(draft.campaigns[i - 1].grade) : `color-mix(in srgb, ${gradeColor(draft.campaigns[i - 1].grade)} 60%, white)` }} />
        )}
        {i < draft.campaigns.length - 1 && end >= firstDay && <span className="grip right-0" style={w < 60 ? { width: 7 } : undefined} onPointerDown={(event) => pullEnd(event, i)} />}
        {set && !pinOnTop && <Pin className={`pointer-events-none absolute ${w < 60 ? 'inset-x-0 bottom-0.5 mx-auto' : 'bottom-1.5 right-3'} h-3 w-3`} fill="currentColor" aria-hidden="true" />}
      </div>
    );
  });

  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_352px] xl:grid-rows-[auto_1fr]">
      <section className="card min-w-0" aria-label="Schedule and charts">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 pt-3 text-xs leading-4 text-slate-700">
          <p>{hint}</p>
          {thisWeek > 0 && <button type="button" className="link" aria-pressed={whole} onClick={() => setWhole(!whole)}>{whole ? 'Hide the days before this week' : `Show ${dates(result, 0, thisWeek - 1)}`}</button>}
        </div>

        <div className="overflow-x-auto overflow-y-hidden px-5 pb-4">
          <div
            ref={box}
            className="relative select-none"
            style={{ minWidth: GUTTER + (count - from) * NARROWEST_DAY }}
            onPointerMove={(event) => {
              const at = from + Math.floor((event.clientX - event.currentTarget.getBoundingClientRect().left - GUTTER) / dayW);
              setDay(at >= from && at < count ? at : null);
            }}
            onPointerLeave={() => setDay(null)}
          >
            {/* weekends, today and the day under the pointer run through everything */}
            <div className="pointer-events-none absolute bottom-0 top-10" style={{ left: GUTTER, width }} aria-hidden="true">
              {result.days.map((d, i) => (d.wknd && i >= from ? <span key={d.iso} className="absolute inset-y-0 bg-slate-100/70" style={{ left: x(i), width: dayW }} /> : null))}
              {day !== null && day >= from && <span className="absolute inset-y-0 bg-ube-200/50" style={{ left: x(day), width: dayW }} />}
              {today !== null && <span className="absolute inset-y-0 w-0.5 bg-ube-600" style={{ left: x(today) - 1 }} />}
            </div>

            <div className="relative h-10 text-xs text-slate-700" style={{ marginLeft: GUTTER, width }}>
              {months.map(({ iso, left }, i) => {
                const space = (months[i + 1]?.left ?? Infinity) - left;
                return space > 28 ? <span key={iso} className="absolute top-1 whitespace-nowrap font-semibold text-slate-900" style={{ left }}>{space > 62 ? formatMonth(iso) : formatMonth(iso).slice(0, 3)}</span> : null;
              })}
              {result.days.map((d, i) => (i >= from && (every || (isMonday(d.iso) && (today === null || Math.abs(i - today) * dayW > 20)) || i === day || i === today) ? (
                <span key={d.iso} className={`absolute bottom-0.5 -translate-x-1/2 rounded px-1 tabular-nums leading-4 ${i === today ? 'z-10 bg-ube-600 font-semibold text-white' : i === day ? 'z-10 bg-slate-900 text-white' : 'bg-white'}`} style={{ left: x(i + 0.5) }}>{Number(d.iso.slice(8))}</span>
              ) : null))}
              {today !== null && <span className="absolute top-1 -translate-x-1/2 font-semibold text-ube-700" style={{ left: x(today + 0.5) }}>Today</span>}
            </div>

            <div className="relative mt-1" style={{ marginLeft: GUTTER, width, height: LANE_H }}>
              {blocks}
              {choice.open && choice.what !== 'clean' && aim !== null && (
                <span className="pointer-events-none absolute inset-y-0 z-10 rounded-lg border-[3px] border-dashed" style={{ left: x(aim), width: choice.length * dayW, borderColor: '#0f172a', background: `color-mix(in srgb, ${gradeColor(pick.group)} 55%, transparent)` }} />
              )}
            </div>
            {/* room that is always there: nothing jumps when the first change is made */}
            <div className="mb-2 mt-1.5 flex items-center" style={{ height: WAS_H + 6 }}>
              {was && (
                <>
                  <span className="sticky left-0 z-20 shrink-0 bg-white text-xs leading-none text-slate-700" style={{ width: GUTTER }}>Before</span>
                  <div style={{ width }} title="The runs before your changes"><MiniPlan draft={was} from={from} height={WAS_H} label="The runs before your changes" /></div>
                </>
              )}
            </div>

            <ReactorRows session={session} pick={pick} choice={choice} carry={carry} axis={axis} day={busy ? null : day} aim={choice.what === 'clean' ? aim : null} onHover={show} onLeave={hide} />

            <div className="relative mt-4">
              {pick.all ? <AllCharts {...pointer} session={session} pick={pick} heights={{ one: 220, each: 400 }} /> : (
                <>
                  <div className="sticky left-0 z-10 w-max max-w-full bg-white pr-2"><ChartHead title={`${dispOf(view.group, grades)} in stock and orders waiting, tons`}><StockKeys view={view} before={!!before} /></ChartHead></div>
                  <StockChart {...chart} height={164} lowest={lowestStock(view, today ?? 0)} />
                </>
              )}
            </div>
            <div className="relative mt-3">
              <div className="sticky left-0 z-10 w-max max-w-full bg-white pr-2"><ChartHead title={pick.all ? 'Orders of all products to load each day, tons' : `${dispOf(view.group, grades)} orders to load each day, tons`}><DueKeys /></ChartHead></div>
              <DueChart {...chart} view={pick.all ? productView(result, null) : view} height={92} names={productNames} />
            </div>
          </div>
        </div>
      </section>

      <Aside><SidePanel session={session} tools={tools} day={aim} onDay={setAim} /></Aside>
      <section className="card min-w-0 px-5 py-4" aria-label={pick.all ? 'Orders of all products' : 'Orders of the product'}><Orders key={shownOrders} session={session} group={shownOrders} most={9} wide /></section>
      <HoverCard above={busy} hover={carry.pointer ? { ...carry.pointer, content: <CarryTip session={session} what={carry.pointer.what} tools={tools} /> } : hover} />
    </div>
  );
}
