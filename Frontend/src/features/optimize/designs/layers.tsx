import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Minus, Plus, Trash2, Undo2 } from 'lucide-react';

import { HoverCard, useHover } from '@/components/ui/HoverCard';
import { Segmented } from '@/components/ui/Segmented';
import { Delta } from '@/components/ui/Delta';
import { figuresOf, isLate, orderKey } from '@/features/plans/figures';
import { formatRounded, formatShortDay, plural } from '@/lib/format';

import { dispOf, gradeColor } from '../grades';
import { campaignTons, ordersByDueDay, overdueByDay } from '../gantt/timeline';
import { CLEAN_DAYS, PAIRS, campaignStarts, mainsFromResult, moveCampaign, moveCleaning, removeCampaign, type Pair } from '../manualPlan';
import type { PlanSession } from '../PlanSession';
import type { PlannedOrder } from '../types';
import type { ReactorDay } from './board';
import { ChartHead, DueChart, DueKeys, StockChart, StockKeys, useWidth } from './charts';
import { Layer, type Anchor } from './Layer';
import { LengthChart, ProductFigures, ProductOrders, RunProduct, beforeOf } from './parts';
import { lengthLimits, productView, setLength, shortestRun } from './productView';
import { AddRun } from './RowsDesign';
import type { Focus } from './useFocus';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const longDay = (iso: string) => `${WEEKDAYS[new Date(`${iso}T00:00:00Z`).getUTCDay()]} ${formatShortDay(iso)}`;

export const orderStatus = (o: PlannedOrder) =>
  (o.status === 'late' ? `${plural(o.late_days ?? 0, 'day')} late` : o.status === 'not_covered' ? 'Not covered' : 'On time');

type View = 'stock' | 'orders' | 'add';

/** Charts and orders of a product, and where one more run of it would help. */
export function ProductDetails({ session, focus, mark }: { session: PlanSession; focus: Focus; mark: { from: number; days: number } | null }) {
  const { result } = session.plan!;
  const [show, setShow] = useState<View>('stock');
  const [day, setDay] = useState<number | null>(null);
  const [box, room] = useWidth<HTMLDivElement>(460);
  const { hover, show: onHover, hide } = useHover();
  const base = beforeOf(session);
  const view = productView(result, focus.group);
  const before = base && productView(base, focus.group);
  const axis = { gutter: 40, dayW: Math.max(3, (room - 40) / result.days.length) };
  const chart = { result, view, before, axis, day, mark, onDay: setDay, onHover, onLeave: hide };
  return (
    <div className="min-w-0">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <ProductFigures view={view} before={before} />
        <Segmented<View> label="Show" value={show} onChange={setShow} options={[{ id: 'stock', label: 'Stock' }, { id: 'orders', label: 'Orders' }, { id: 'add', label: 'Add a run' }]} />
      </div>
      <div ref={box} className="min-h-[262px]">
        {show === 'stock' && (
          <>
            <ChartHead title="In stock and orders waiting, tons"><StockKeys view={view} before={!!before} /></ChartHead>
            <StockChart {...chart} height={126} />
            <div className="mt-2.5">
              <ChartHead title="Orders to load, tons"><DueKeys /></ChartHead>
              <DueChart {...chart} height={56} names={session.productNames} dates />
            </div>
          </>
        )}
        {show === 'orders' && <div className="max-h-[262px] overflow-y-auto pr-2"><ProductOrders session={session} view={view} most={80} /></div>}
        {show === 'add' && (
          <>
            <ChartHead title="Orders on time with one more run, by its first day" />
            <AddRun session={session} focus={focus} axis={{ gutter: 8, dayW: (room - 16) / result.days.length }} />
            <p className="mt-3 text-xs leading-5 text-slate-500">Click a column to add the run on those days. The numbers are orders on time, more or fewer than now; a triangle marks a broken plant rule.</p>
          </>
        )}
      </div>
      <HoverCard hover={hover} />
    </div>
  );
}

/** The card may cover the figures of the plan, so it has the main one, and the way back. */
function PlanNow({ session }: { session: PlanSession }) {
  const { plan, editor } = session;
  const now = figuresOf(plan!.result, null);
  const base = beforeOf(session);
  return (
    <div className="ml-auto flex items-center gap-2 text-[13px] text-slate-600">
      <span className="text-right leading-4">
        <span className="block text-xs">Whole plan on time</span>
        <span className="font-semibold tabular-nums text-slate-900">{now.onTime} of {now.orders}</span>
        {base && <Delta figure="onTime" before={figuresOf(base, null)} after={now} className="ml-1.5 align-[-2px]" sameText="0" />}
      </span>
      <button type="button" className="icon-btn" disabled={plan!.at === 0} aria-label="Undo the last change" title="Undo (Ctrl+Z)" onClick={() => editor.jump('undo')}><Undo2 className="h-4 w-4" /></button>
    </div>
  );
}

/** A run: everything about its product, and every way to change it. */
export function RunLayer({ session, focus, anchor, name, onClose }: { session: PlanSession; focus: Focus; anchor: Anchor; name: string; onClose: () => void }) {
  const { draft, result } = session.plan!;
  const index = focus.campaign!;
  const run = draft.campaigns[index];
  const start = campaignStarts(draft)[index];
  const last = index === draft.campaigns.length - 1;
  const { from, to } = lengthLimits(draft, index);
  const day = (i: number) => formatShortDay(result.days[Math.min(i, result.days.length - 1)].iso);
  const resize = (days: number) => focus.change(setLength(draft, index, days), last ? start + run.days - 1 : start);
  const move = (by: number) => {
    const moved = moveCampaign(draft, index, index + by);
    focus.change(moved, campaignStarts(moved)[index + by]);
  };
  const shortest = shortestRun(session.rules, run.grade);
  const title = dispOf(run.grade, session.grades);
  return (
    <Layer
      anchor={anchor} name={name} label={`Run of ${title}`} width={820} onClose={onClose}
      onKey={(event: KeyboardEvent<HTMLElement>) => { if (event.key.startsWith('Arrow') || event.key === 'Delete') focus.onKey(event, index); }}
      head={(
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex min-w-44 items-center gap-2.5">
            <span className="h-9 w-2 rounded-full" style={{ background: gradeColor(run.grade) }} aria-hidden="true" />
            <div>
              <h2 className="text-base font-semibold leading-5 text-slate-900">{title}</h2>
              <p className="text-[13px] leading-5 text-slate-600">{day(start)} to {day(start + run.days - 1)}, {formatRounded(campaignTons(draft, result)[index])} t</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5" role="group" aria-label="Length">
            <button type="button" className="icon-btn h-9 w-9" disabled={run.days <= from} aria-label="One day shorter" onClick={() => resize(run.days - 1)}><Minus className="h-4 w-4" /></button>
            <span className={`min-w-16 text-center text-base font-semibold tabular-nums ${run.days < shortest && !last ? 'text-rose-700' : 'text-slate-900'}`} title={`The shortest run is ${plural(shortest, 'day')}`}>{plural(run.days, 'day')}</span>
            <button type="button" className="icon-btn h-9 w-9" disabled={run.days >= to} aria-label="One day longer" onClick={() => resize(run.days + 1)}><Plus className="h-4 w-4" /></button>
          </div>
          <div className="flex items-center gap-1.5">
            <button type="button" className="icon-btn h-9 w-9" disabled={index === 0} aria-label="Move earlier" title="Move earlier" onClick={() => move(-1)}><ArrowLeft className="h-4 w-4" /></button>
            <button type="button" className="icon-btn h-9 w-9" disabled={last} aria-label="Move later" title="Move later" onClick={() => move(1)}><ArrowRight className="h-4 w-4" /></button>
            <button type="button" className="icon-btn h-9 w-9" aria-label="Remove the run" title="Remove the run" disabled={draft.campaigns.length < 2} onClick={() => { onClose(); focus.change(removeCampaign(draft, index), Math.max(0, start - 1)); }}><Trash2 className="h-4 w-4" /></button>
          </div>
          <PlanNow session={session} />
        </div>
      )}
    >
      <div className="grid grid-cols-1 gap-x-6 gap-y-5 md:grid-cols-[minmax(0,1fr)_280px]">
        <ProductDetails session={session} focus={focus} mark={{ from: start, days: run.days }} />
        <div className="min-w-0">
          <h3 className="text-[13px] font-semibold text-slate-900">Orders on time with another length</h3>
          <LengthChart session={session} focus={focus} height={98} />
          <h3 className="mb-1.5 mt-2.5 text-[13px] font-semibold text-slate-900">Make another product instead</h3>
          <RunProduct session={session} focus={focus} />
          <p className="mt-1.5 text-xs leading-4 text-slate-500">Orders on time compared with now. A triangle: breaks a plant rule.</p>
        </div>
      </div>
    </Layer>
  );
}

/** A product: its charts, its orders, and its runs in the plan. */
export function ProductLayer({ session, focus, anchor, name, onClose, onRun }: {
  session: PlanSession; focus: Focus; anchor: Anchor; name: string; onClose: () => void; onRun: (index: number) => void;
}) {
  const { draft, result } = session.plan!;
  const starts = campaignStarts(draft);
  const tons = campaignTons(draft, result);
  const runs = draft.campaigns.map((c, i) => ({ ...c, i })).filter((c) => c.grade === focus.group);
  const title = dispOf(focus.group, session.grades);
  return (
    <Layer
      anchor={anchor} name={name} label={title} width={820} onClose={onClose}
      head={(
        <div className="flex items-center gap-2.5">
          <span className="h-9 w-2 rounded-full" style={{ background: gradeColor(focus.group) }} aria-hidden="true" />
          <div>
            <h2 className="text-base font-semibold leading-5 text-slate-900">{title}</h2>
            <p className="text-[13px] leading-5 text-slate-600">{runs.length ? `${plural(runs.length, 'run')}, ${plural(runs.reduce((sum, r) => sum + r.days, 0), 'day')}` : 'Not made in this plan'}</p>
          </div>
        </div>
      )}
    >
      <div className="grid grid-cols-1 gap-x-6 gap-y-5 md:grid-cols-[minmax(0,1fr)_240px]">
        <ProductDetails session={session} focus={focus} mark={null} />
        <div>
          <h3 className="mb-2 text-[13px] font-semibold text-slate-900">Its runs</h3>
          {runs.map((r) => (
            <button key={r.i} type="button" onClick={() => onRun(r.i)} className="mb-1.5 flex w-full items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 text-left text-[13px] hover:border-slate-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ube-600">
              <span className="text-slate-900">{formatShortDay(result.days[starts[r.i]].iso)} to {formatShortDay(result.days[starts[r.i] + r.days - 1].iso)}</span>
              <span className="tabular-nums text-slate-600">{r.days} d, {formatRounded(tons[r.i])} t</span>
            </button>
          ))}
          {!runs.length && <p className="text-[13px] text-slate-600">Choose “Add a run”, or click an empty place in its row.</p>}
        </div>
      </div>
    </Layer>
  );
}

const Fact = ({ name, children }: { name: string; children: ReactNode }) => (
  <div className="flex items-baseline justify-between gap-4 border-b border-slate-100 py-1.5 last:border-0">
    <dt className="text-slate-600">{name}</dt>
    <dd className="text-right font-medium tabular-nums text-slate-900">{children}</dd>
  </div>
);

/** A cleaning: how long the reactors were used before it, and moving it. `nth` counts the cleanings of the pair. */
export function CleaningLayer({ session, pair, nth, days, anchor, name, onClose }: {
  session: PlanSession; pair: Pair; nth: number; days: ReactorDay[]; anchor: Anchor; name: string; onClose: () => void;
}) {
  const { plan, editor, rules } = session;
  const { draft, result } = plan!;
  const [asked, setAsked] = useState<{ from: number; to: number } | null>(null);
  const mine = draft.cleanings.map((c, index) => ({ ...c, index })).filter((c) => c.pair === pair).sort((a, b) => a.start - b.start);
  const cleaning = mine[Math.min(nth, mine.length - 1)];
  if (!cleaning) return null;
  const length = rules?.cleaning_days ?? CLEAN_DAYS;
  const limit = rules?.max_age_days;
  const end = Math.min(result.days.length, cleaning.start + length);
  const next = mine[nth + 1];
  const again = days.findIndex((d, i) => i >= end && d.status === 'prod');
  // the plant cleans RX3-4 on the first day after VCR has run on all four reactors
  const mains = mainsFromResult(result);
  const isVcr = (i: number) => !!rules?.vcr_grades.includes(mains[i]);
  const afterVcr = pair === 'RX3-4' && cleaning.start > 0 && isVcr(cleaning.start - 1) && !isVcr(cleaning.start);
  const day = (i: number) => formatShortDay(result.days[Math.max(0, Math.min(i, result.days.length - 1))].iso);
  const move = (by: number) => {
    const to = cleaning.start + by;
    setAsked({ from: cleaning.start, to });
    editor.commit(moveCleaning(draft, cleaning.index, to, result.days.length));
  };
  /** asked for other days than the rules allow */
  const elsewhere = asked && !plan!.checking && cleaning.start !== asked.to;
  return (
    <Layer
      anchor={anchor} name={name} label={`Cleaning of ${pair}`} width={400} onClose={onClose}
      head={<><h2 className="text-base font-semibold leading-5 text-slate-900">Cleaning of {pair}</h2><p className="text-[13px] leading-5 text-slate-600">{day(cleaning.start)} to {day(end - 1)}, {plural(end - cleaning.start, 'day')}</p></>}
    >
      <dl className="text-[13px]">
        <Fact name="Used before it">{plural(days[cleaning.start].from, 'day')}{limit ? ` of at most ${limit}` : ''}</Fact>
        <Fact name="Runs again">{again < 0 ? 'after this plan' : `from ${day(again)}`}</Fact>
        <Fact name={next ? 'Used until the next cleaning' : 'Used by the end of the plan'}>{plural(days[(next?.start ?? result.days.length) - 1].to, 'day')}</Fact>
        <Fact name="Meanwhile">{PAIRS.find((p) => p !== pair)} runs</Fact>
      </dl>
      {afterVcr ? (
        <p className="mt-3 rounded-lg bg-slate-100 px-3 py-2 text-[13px] leading-5 text-slate-800">These days are fixed: RX3-4 is always cleaned right after the VCR runs. Move or resize those runs and the cleaning moves with them.</p>
      ) : (
      <>
      <div className="mt-3 grid grid-cols-4 gap-1.5" role="group" aria-label="Move the cleaning">
        {[-7, -1, 1, 7].map((by) => (
          <button key={by} type="button" className="btn btn-sm px-1" disabled={plan!.checking || cleaning.start + by < 0 || cleaning.start + by >= result.days.length} onClick={() => move(by)}
            aria-label={`${plural(Math.abs(by), 'day')} ${by < 0 ? 'earlier' : 'later'}`}>
            {by < 0 && <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />}{Math.abs(by)} d{by > 0 && <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
          </button>
        ))}
      </div>
      <p className={`mt-2 text-xs leading-5 ${elsewhere ? 'font-medium text-slate-900' : 'text-slate-500'}`} role="status">
        {elsewhere ? (cleaning.start === asked.from ? `The rules do not allow ${day(asked.to)}, so it stays.` : `The rules do not allow ${day(asked.to)}. It went to the nearest days they do.`)
          : 'It always goes to the nearest days the plant rules allow.'}
      </p>
      </>
      )}
    </Layer>
  );
}

/** One day of the plan: the output, the reactors and the orders to load. */
export function DayLayer({ session, day, reactors, anchor, name, onClose, onDay }: {
  session: PlanSession; day: number; reactors: Record<Pair, ReactorDay[]>; anchor: Anchor; name: string; onClose: () => void; onDay: (day: number) => void;
}) {
  const { grades, productNames, rules, plan } = session;
  const { result } = plan!;
  const today = result.days[day];
  const { orders } = ordersByDueDay(result)[day];
  return (
    <Layer
      anchor={anchor} name={name} label={longDay(today.iso)} width={420} onClose={onClose}
      head={(
        <div className="flex items-center gap-2">
          <button type="button" className="icon-btn" aria-label="The day before" disabled={day === 0} onClick={() => onDay(day - 1)}><ArrowLeft className="h-4 w-4" /></button>
          <button type="button" className="icon-btn" aria-label="The next day" disabled={day === result.days.length - 1} onClick={() => onDay(day + 1)}><ArrowRight className="h-4 w-4" /></button>
          <h2 className="ml-1 text-base font-semibold text-slate-900">{longDay(today.iso)}</h2>
        </div>
      )}
    >
      <dl className="text-[13px]">
        {today.parts.map((p) => <Fact key={p.grade} name={`Makes ${dispOf(p.grade, grades)}`}>{formatRounded(p.tons)} t</Fact>)}
        {PAIRS.map((pair) => <Fact key={pair} name={pair}>{reactorWords(reactors[pair][day], rules?.max_age_days)}</Fact>)}
        <Fact name="Orders waiting">{formatRounded(overdueByDay(result)[day])} t</Fact>
      </dl>
      <h3 className="mt-3 text-[13px] font-semibold text-slate-900">{orders.length ? `${plural(orders.length, 'order')} to load` : 'No orders to load'}</h3>
      <ul className="mt-1 max-h-56 overflow-y-auto text-[13px]">
        {orders.map((o) => (
          <li key={orderKey(o)} className="flex items-baseline justify-between gap-3 border-b border-slate-100 py-1.5 last:border-0">
            <span className="min-w-0 truncate text-slate-900">{productNames[o.material_no] ?? o.material_no}, {formatRounded(o.open_tons)} t</span>
            <span className={`shrink-0 font-medium ${isLate(o) ? 'text-rose-700' : 'text-slate-600'}`}>{orderStatus(o)}</span>
          </li>
        ))}
      </ul>
    </Layer>
  );
}

export function reactorWords(day: ReactorDay, limit?: number): string {
  if (day.status === 'clean') return 'Cleaning';
  if (day.status === 'stop') return 'Stopped';
  const used = `${day.to} ${limit ? `of ${limit} ` : ''}days used`;
  return day.status === 'idle' ? `Standby, ${used}` : used;
}
