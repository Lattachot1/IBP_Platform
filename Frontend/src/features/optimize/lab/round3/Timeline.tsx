import { useEffect, useState, type PointerEvent as ReactPointerEvent } from 'react';

import { HoverCard, useHover } from '@/components/ui/HoverCard';
import { daysBetween, mondayOf } from '@/lib/dates';
import { formatMonth, formatRounded, plural } from '@/lib/format';

import { ChartHead, DueChart, DueKeys, StockChart, StockKeys, isMonday, useWidth } from '../../designs/charts';
import { beforeOf } from '../../designs/parts';
import { productView } from '../../designs/productView';
import { usePreviewDrag } from '../../designs/usePreviewDrag';
import { campaignTons } from '../../gantt/timeline';
import { dispOf, gradeColor, gradeInk } from '../../grades';
import { campaignStarts, conflictDaysOf } from '../../manualPlan';
import type { PlanSession } from '../../PlanSession';
import { slideRun, withDays } from '../edits';
import { lowestStock } from '../facts';
import { Orders } from '../Orders';
import { useToday, type Pick } from '../pick';
import { useFirstDay } from '../useChoices';
import { useDayChoice } from '../useDayChoice';
import { dates } from '../words';
import { Aside } from './Aside';
import { MiniPlan } from './choices';
import { CleaningTip, DragTip, leastDays, useCleaningDrag, useRunKeys } from './drags';
import { ReactorRows } from './ReactorRows';
import { SidePanel } from './SidePanel';

import '../lab.css';

const NARROWEST_DAY = 11;
const GUTTER = 60;
const LANE_H = 80;
/** the plan before the changes, under the lane */
const WAS_H = 7;
/** a letter of the name in a run, in px */
const LETTER = 7.8;

/** The plan on one line from this week on, the charts of the chosen product on the same days under it, and its controls beside it. */
export function Timeline({ session, focus: pick }: { session: PlanSession; focus: Pick }) {
  const { plan, grades, rules, editor, productNames } = session;
  const { result } = plan!;
  const today = useToday(session);
  const firstDay = useFirstDay(session);
  const choice = useDayChoice(session, pick);
  const [box, room] = useWidth<HTMLDivElement>();
  /** under the pointer, on the time line and in the small calendar */
  const [day, setDay] = useState<number | null>(null);
  const [aim, setAim] = useState<number | null>(null);
  const [whole, setWhole] = useState(false);
  const { hover, show, hide } = useHover();
  const cleaning = useCleaningDrag(pick, choice, hide);
  const onKey = useRunKeys(session, pick, firstDay);
  const { held, begin } = usePreviewDrag<'move' | 'resize'>({ draft: plan!.draft, editor, onDrop: pick.drop });
  useEffect(() => { if (!choice.open) setAim(null); }, [choice.open]);

  const count = result.days.length;
  const thisWeek = today === null ? 0 : Math.max(0, daysBetween(result.start_date, mondayOf(result.days[today].iso)));
  const from = whole ? 0 : thisWeek;
  const dayW = Math.max(NARROWEST_DAY, (room - GUTTER) / (count - from));
  const width = (count - from) * dayW;
  const x = (d: number) => (d - from) * dayW;
  const axis = { gutter: GUTTER, dayW, from };

  const draft = held?.draft ?? plan!.draft;
  const starts = campaignStarts(draft);
  const tons = campaignTons(draft, result);
  const broken = conflictDaysOf(result);
  const base = beforeOf(session);
  const was = plan!.at > 0 ? plan!.steps[0].draft : null;
  const views = grades.map((g) => productView(result, g.id));
  const view = views[Math.max(0, grades.findIndex((g) => g.id === pick.group))];
  const before = base && productView(base, view.group);
  const chart = { result, view, before, axis, day, bare: true, onDay: setDay, onHover: show, onLeave: hide };
  const every = dayW >= 17;
  const months = result.days.flatMap(({ iso }, i) => {
    if (i < from || (i > from && !iso.endsWith('-01'))) return [];
    // the word "Today" has its place, the month steps aside
    const close = today !== null && (today - i) * dayW > -22 && (today - i) * dayW < 74;
    return [{ iso, left: close ? x(today + 0.5) + 24 : x(i) + 2 }];
  });
  const busy = !!held || !!cleaning.hand;

  function moveRun(event: ReactPointerEvent<HTMLElement>, index: number) {
    if (event.button !== 0) return;
    const own = plan!.draft;
    hide();
    pick.selectRun(index);
    begin(event, 'move', index, (_, dx) => slideRun(own, index, Math.round(dx / dayW), firstDay));
  }
  /** pull the end of run `edge`; `index` is the run that was taken by one of its sides */
  function pullEnd(event: ReactPointerEvent<HTMLElement>, edge: number, index: number) {
    if (event.button !== 0) return;
    const own = plan!.draft;
    const { days } = own.campaigns[edge];
    const least = leastDays(campaignStarts(own)[edge], firstDay);
    hide();
    pick.selectRun(index);
    begin(event, 'resize', index, (_, dx) => ({ draft: withDays(own, edge, Math.max(least, days + Math.round(dx / dayW)), rules), index }));
  }

  const blocks = draft.campaigns.map((run, i) => {
    const end = starts[i] + run.days;
    if (end <= from) return null;
    const name = dispOf(run.grade, grades);
    const [left, right] = [x(Math.max(starts[i], from)), x(end)];
    const w = right - left - 2;
    const mine = held?.index === i;
    const on = held ? mine : pick.campaign === i && !pick.cleaning;
    const shown = run.grade === view.group;
    const breaks = Array.from({ length: run.days }, (_, d) => starts[i] + d).some((d) => broken.has(d));
    const period = dates(result, starts[i], end - 1);
    const upright = w < name.length * LETTER + 16;
    // the days that are over are paler
    const over = today === null ? 0 : Math.max(0, Math.min(1, (x(today) - left) / (right - left)));
    const color = shown ? gradeColor(run.grade) : `color-mix(in srgb, ${gradeColor(run.grade)} 26%, white)`;
    const pale = `color-mix(in srgb, ${gradeColor(run.grade)} ${shown ? 55 : 12}%, white)`;
    return (
      <div
        key={i} role="button" tabIndex={0} aria-pressed={on}
        aria-label={`${name}, ${period}, ${plural(run.days, 'day')}${breaks ? ', breaks a plant rule' : ''}`}
        className={`run ${on ? 'is-on' : ''} ${mine ? 'is-held' : ''} ${breaks ? 'is-broken' : ''} ${choice.open && !on ? 'opacity-60' : ''}`}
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
              <div>{period}, {formatRounded(tons[i])} t</div>
              <div className="text-slate-600">{end < firstDay ? 'This run is over' : starts[i] < firstDay ? 'It has started: pull its right edge to change its length' : 'Drag it to move it, pull its edge to change its length'}</div>
            </>
          ));
        }}
        onPointerLeave={hide}
      >
        {i > 0 && starts[i] >= firstDay && w >= 60 && <span className="grip left-0" onPointerDown={(event) => pullEnd(event, i - 1, i)} />}
        {upright ? (
          <span className={`pointer-events-none flex h-full flex-col items-center overflow-hidden pt-1 ${w < 18 ? 'text-[10px]' : 'text-[11.5px]'}`}>
            <span className="whitespace-nowrap font-medium tabular-nums leading-[14px]">{run.days}{w >= 28 ? ' d' : ''}</span>
            <span className="upright min-h-0 flex-1 font-semibold leading-none">{name}</span>
          </span>
        ) : (
          <span className="pointer-events-none flex h-full flex-col justify-center overflow-hidden whitespace-nowrap pl-2.5 pr-1 leading-[18px]">
            <span className="text-[13px] font-semibold">{name}</span>
            <span className="text-xs tabular-nums">{plural(run.days, 'day')}</span>
            {w >= 74 && <span className="text-xs tabular-nums">{formatRounded(tons[i])} t</span>}
          </span>
        )}
        {i < draft.campaigns.length - 1 && end >= firstDay && <span className="grip right-0" style={w < 60 ? { width: 7 } : undefined} onPointerDown={(event) => pullEnd(event, i, i)} />}
      </div>
    );
  });

  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_352px] xl:grid-rows-[auto_1fr]">
      <section className="card min-w-0" aria-label="Schedule and charts">
        <div className="grid grid-cols-4 gap-1.5 px-5 pt-4 sm:grid-cols-7" role="group" aria-label="Product">
          {views.map((v) => {
            const on = view.group === v.group && !pick.cleaning;
            return (
              <button key={v.group} type="button" aria-pressed={on} onClick={() => pick.selectGroup(v.group)}
                className={`min-w-0 rounded-lg border px-2 pb-1.5 pt-1 text-left transition-shadow focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ube-600 ${on ? 'border-slate-900 shadow-[0_0_0_1px_#0f172a]' : 'border-slate-200 hover:border-slate-400'}`}>
                <span className="mb-1 block h-1 rounded-full" style={{ background: gradeColor(v.group) }} aria-hidden="true" />
                <span className="block truncate text-[13px] font-semibold leading-[18px] text-slate-900">{dispOf(v.group, grades)}</span>
                <span className={`block truncate text-xs leading-4 tabular-nums ${v.lateTons > 0.5 ? 'font-medium text-rose-700' : 'text-slate-600'}`}>{v.lateTons > 0.5 ? `${formatRounded(v.lateTons)} t late` : v.orders.length ? 'on time' : 'no orders'}</span>
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 pt-3 text-xs leading-4 text-slate-600">
          <p>Drag a run or a cleaning to move it. Pull the edge of a run to change its length. Click anything for its details.</p>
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

            <div className="relative h-10 text-xs text-slate-600" style={{ marginLeft: GUTTER, width }}>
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
                  <span className="sticky left-0 z-20 shrink-0 bg-white text-[11px] leading-none text-slate-600" style={{ width: GUTTER }}>Before</span>
                  <div style={{ width }} title="The runs before your changes"><MiniPlan draft={was} from={from} height={WAS_H} label="The runs before your changes" /></div>
                </>
              )}
            </div>

            <ReactorRows session={session} pick={pick} choice={choice} drag={cleaning} axis={axis} day={busy ? null : day} aim={choice.what === 'clean' ? aim : null} onHover={show} onLeave={hide} />

            <div className="relative mt-4">
              <div className="sticky left-0 z-10 w-max max-w-full bg-white pr-2"><ChartHead title={`${dispOf(view.group, grades)} in stock and orders waiting, tons`}><StockKeys view={view} before={!!before} /></ChartHead></div>
              <StockChart {...chart} height={164} lowest={lowestStock(view, today ?? 0)} />
            </div>
            <div className="relative mt-3">
              <div className="sticky left-0 z-10 w-max max-w-full bg-white pr-2"><ChartHead title={`${dispOf(view.group, grades)} orders to load each day, tons`}><DueKeys /></ChartHead></div>
              <DueChart {...chart} height={92} names={productNames} />
            </div>
          </div>
        </div>
      </section>

      <Aside><SidePanel session={session} pick={pick} choice={choice} day={aim} onDay={setAim} /></Aside>
      <section className="card min-w-0 px-5 py-4" aria-label="Orders of the product"><Orders key={view.group} session={session} group={view.group} most={9} wide /></section>
      <HoverCard above={busy} hover={held ? { x: held.x, y: held.y, content: <DragTip session={session} held={held} firstDay={firstDay} /> }
        : cleaning.hand ? { x: cleaning.hand.x, y: cleaning.hand.y, content: <CleaningTip session={session} choice={choice} hand={cleaning.hand} /> } : hover} />
    </div>
  );
}
