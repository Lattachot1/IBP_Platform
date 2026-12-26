import type { ReactNode } from 'react';
import { AlertTriangle, ArrowLeft, ArrowRight, Minus, Plus, Trash2 } from 'lucide-react';

import { Delta } from '@/components/ui/Delta';
import { FIGURES, compareFigure, figuresOf, isLate, orderKey, orderMoves } from '@/features/plans/figures';
import { formatRounded, formatShortDay, plural, signed } from '@/lib/format';

import { dispOf, gradeColor, gradeInk } from '../grades';
import { campaignStarts, moveCampaign, removeCampaign, setCampaignGrade, type Draft } from '../manualPlan';
import type { PlanSession } from '../PlanSession';
import type { OptimizeResult } from '../types';
import { lengthLimits, setLength, shortestRun, type ProductView } from './productView';
import type { Focus } from './useFocus';
import { useOptionEffects, type Effect } from './useOptionEffects';

const BETTER = '#0052a3';
const WORSE = '#d9480f';

/** The first plan of the session, once something differs from it. */
export function beforeOf(session: PlanSession): OptimizeResult | null {
  const { plan, edited } = session;
  if (!plan) return null;
  const first = plan.steps[0].result;
  return edited || plan.result !== plan.steps[plan.at].result ? first : null;
}

/** The whole plan in one row, with what the changes did to it. */
export function PlanFigures({ session, rules = true, children }: {
  session: PlanSession;
  /** false: the design shows the broken rules itself */
  rules?: boolean;
  children?: ReactNode;
}) {
  const { result } = session.plan!;
  const base = beforeOf(session);
  const now = figuresOf(result, null);
  const then = base && figuresOf(base, null);
  const conflicts = result.checks.filter((c) => c.level === 'conflict');
  const share = now.orders ? now.onTime / now.orders : 1;
  return (
    <section className="card overflow-hidden" aria-label="Figures of the plan">
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 px-5 py-4">
      <dl className="grid flex-1 grid-cols-2 gap-x-8 gap-y-3 sm:flex sm:flex-wrap sm:items-start sm:gap-x-10">
        <div className="col-span-2 min-w-52 flex-1 sm:max-w-xs">
          <dt className="flex items-baseline justify-between text-xs text-slate-600">Orders on time{then && <Delta figure="onTime" before={then} after={now} />}</dt>
          <dd>
            <span className="text-2xl font-semibold tabular-nums leading-8 text-slate-900">{formatRounded(now.onTime)}</span>
            <span className="text-sm text-slate-600"> of {formatRounded(now.orders)}</span>
            <span className="mt-1 block h-2 overflow-hidden rounded-full bg-ube-100" aria-hidden="true">
              <span className="block h-full rounded-full bg-ube-600 transition-[width] duration-300" style={{ width: `${share * 100}%` }} />
            </span>
          </dd>
        </div>
        {FIGURES.filter((f) => ['lateTons', 'production', 'forecastShort', 'changeovers'].includes(f.key)).map((f) => (
          <div key={f.key} title={f.hint}>
            <dt className="text-xs text-slate-600">{f.label}</dt>
            <dd className="text-lg font-semibold tabular-nums leading-8 text-slate-900">{f.format(now[f.key]!)}</dd>
            <dd className="h-4">{then && compareFigure(f, then, now)?.verdict !== 'same' && <Delta figure={f.key} before={then} after={now} />}</dd>
          </div>
        ))}
      </dl>
      {children}
      </div>
      {session.plan!.error && <p role="alert" className="border-t border-rose-100 bg-rose-50 px-5 py-2 text-[13px] text-rose-800">The change could not be checked: {session.plan!.error}</p>}
      {rules && conflicts.length > 0 && (
        <p className="flex gap-2 border-t border-rose-100 bg-rose-50 px-5 py-2 text-[13px] font-medium leading-5 text-rose-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {conflicts[0].text}{conflicts.length > 1 ? `, and ${plural(conflicts.length - 1, 'more broken rule')}` : ''}
        </p>
      )}
    </section>
  );
}

/** Broken plant rules, over the lower edge of the screen: nothing on the page moves when one comes or goes. */
export function RulesBar({ session }: { session: PlanSession }) {
  const conflicts = session.plan!.result.checks.filter((c) => c.level === 'conflict');
  if (!conflicts.length) return null;
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-4 z-30 flex justify-center px-4">
      <details className="pointer-events-auto max-h-[50vh] max-w-2xl overflow-y-auto rounded-xl border border-rose-300 bg-white px-4 py-2.5 text-[13px] font-medium leading-5 text-rose-800 shadow-[0_12px_32px_rgba(15,23,42,0.22)]">
        <summary className="flex cursor-pointer list-none gap-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {conflicts[0].text}{conflicts.length > 1 ? `, and ${plural(conflicts.length - 1, 'more broken rule')}` : ''}
        </summary>
        {conflicts.length > 1 && <ul className="mt-2 list-disc space-y-1 border-t border-rose-100 pl-10 pt-2">{conflicts.slice(1).map((c) => <li key={c.text}>{c.text}</li>)}</ul>}
      </details>
    </div>
  );
}

/** The product on show: its own orders, output and stock. */
export function ProductFigures({ view, before }: { view: ProductView; before: ProductView | null }) {
  const change = (now: number, then: number | undefined, better: 'up' | 'down', unit = '') => {
    const by = then === undefined ? 0 : Math.round(now - then);
    if (!by) return null;
    const good = by > 0 === (better === 'up');
    return <span className={`ml-1.5 text-xs font-medium ${good ? 'text-emerald-700' : 'text-rose-700'}`}>{signed(by)}{unit}<span className="sr-only">, {good ? 'better' : 'worse'}</span></span>;
  };
  const rows: [string, ReactNode][] = [
    ['Orders on time', <>{view.onTime} of {view.orders.length}{change(view.onTime, before?.onTime, 'up')}</>],
    ['Late', <>{formatRounded(view.lateTons)} t{change(view.lateTons, before?.lateTons, 'down', ' t')}</>],
    ['Made', <>{formatRounded(view.madeTons)} t{change(view.madeTons, before?.madeTons, 'up', ' t')}</>],
  ];
  return (
    <dl className="flex flex-wrap gap-x-7 gap-y-2">
      {rows.map(([name, value]) => (
        <div key={name}>
          <dt className="text-xs text-slate-600">{name}</dt>
          <dd className="whitespace-nowrap text-sm font-semibold tabular-nums text-slate-900">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export const effectWords = (effect: Effect | undefined) => {
  if (!effect) return 'not worked out yet';
  const orders = effect.onTime === 0 ? 'as many orders on time' : `${plural(Math.abs(effect.onTime), 'order')} ${effect.onTime > 0 ? 'more' : 'fewer'} on time`;
  const late = Math.round(effect.lateTons);
  return `${orders}, late ${late === 0 ? 'tons unchanged' : `${signed(late)} t`}${effect.breaks ? `. Breaks a rule: ${effect.breaks}` : ''}`;
};

/** Orders on time, more or fewer, before the change is made. */
export function EffectMark({ effect }: { effect: Effect | undefined }) {
  if (!effect) return <span className="inline-block h-3 w-6 animate-pulse rounded bg-slate-200 motion-reduce:animate-none" aria-hidden="true" />;
  const color = effect.onTime > 0 ? 'text-emerald-700' : effect.onTime < 0 ? 'text-rose-700' : 'text-slate-500';
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-semibold tabular-nums ${color}`}>
      {effect.breaks && <AlertTriangle className="h-3 w-3 text-amber-600" aria-hidden="true" />}
      {effect.onTime === 0 ? '0' : signed(effect.onTime)}
    </span>
  );
}

/** One button per product; each says what the orders would do. */
export function ProductChoice({ session, options, current, onPick, columns = 2 }: {
  session: PlanSession;
  options: { grade: string; draft: Draft }[];
  current: string | null;
  onPick: (draft: Draft) => void;
  columns?: 2 | 3;
}) {
  const effects = useOptionEffects(session, options.filter((o) => o.grade !== current).map((o) => ({ key: o.grade, draft: o.draft })));
  return (
    <div className={`grid grid-cols-2 gap-1.5 ${columns === 3 ? 'sm:grid-cols-3' : ''}`}>
      {options.map(({ grade, draft }) => {
        const chosen = grade === current;
        const name = dispOf(grade, session.grades);
        return (
          <button
            key={grade}
            type="button"
            aria-pressed={chosen}
            title={chosen ? undefined : effectWords(effects[grade])}
            aria-label={chosen ? name : `${name}: ${effectWords(effects[grade])}`}
            onClick={() => { if (!chosen) onPick(draft); }}
            className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[13px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-ube-600 ${chosen ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 text-slate-800 hover:border-slate-400'}`}
          >
            <span className="h-3 w-3 shrink-0 rounded-[3px]" style={{ background: gradeColor(grade) }} aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate">{name}</span>
            {!chosen && <EffectMark effect={effects[grade]} />}
          </button>
        );
      })}
    </div>
  );
}

export const EffectNote = () => (
  <p className="mt-2 text-xs leading-5 text-slate-500">
    The numbers are orders on time, more or fewer than now. <AlertTriangle className="inline h-3 w-3 text-amber-600" aria-label="The triangle" /> breaks a plant rule.
  </p>
);

/** Columns up and down from "as it is now": what each choice does to the orders on time. Click one to make it. */
export function EffectColumns({ items, height = 124 }: {
  items: { key: string; label: string; name: string; effect: Effect | undefined; now?: boolean; onPick: () => void }[];
  height?: number;
}) {
  const most = Math.max(1, ...items.map((i) => Math.abs(i.effect?.onTime ?? 0)));
  // a number over the highest column, one under the lowest, then the mark of a broken rule and the label
  const half = (height - 48) / 2;
  const zero = 16 + half;
  return (
    <div className="flex" style={{ height: height + 20 }}>
      {items.map((item) => {
        const n = item.effect?.onTime ?? 0;
        const size = (Math.abs(n) / most) * half;
        return (
          <button
            key={item.key}
            type="button"
            disabled={item.now}
            title={item.now ? 'As it is now' : `${item.name}: ${effectWords(item.effect)}`}
            aria-label={item.now ? `${item.name}, as it is now` : `${item.name}: ${effectWords(item.effect)}`}
            onClick={item.onPick}
            className="group relative min-w-0 flex-1 rounded-md hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ube-600 disabled:bg-slate-100"
          >
            <span className="absolute inset-x-0 border-t border-slate-300" style={{ top: zero }} />
            {size > 0 && (
              <span
                className={`absolute left-1/2 w-[min(20px,60%)] -translate-x-1/2 ${n > 0 ? 'rounded-t' : 'rounded-b'}`}
                style={{ background: n > 0 ? BETTER : WORSE, height: Math.max(3, size), top: n > 0 ? zero - Math.max(3, size) : zero }}
              />
            )}
            {!item.now && (
              <span className="absolute inset-x-0 text-center text-[11px] font-medium tabular-nums leading-[14px] text-slate-800" style={{ top: n >= 0 ? zero - Math.max(3, size) - 15 : zero + Math.max(3, size) + 1 }}>
                {item.effect ? (n === 0 ? '0' : signed(n)) : ''}
              </span>
            )}
            {item.effect?.breaks && <AlertTriangle className="absolute left-1/2 h-3 w-3 -translate-x-1/2 text-amber-600" style={{ bottom: 20 }} aria-hidden="true" />}
            <span className={`absolute inset-x-0 bottom-0 text-center text-[11px] tabular-nums leading-5 ${item.now ? 'font-semibold text-slate-900' : 'text-slate-600'}`}>{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** What each length of the run would do to the orders on time. */
export function LengthChart({ session, focus, reach = 3, height }: { session: PlanSession; focus: Focus; reach?: number; height?: number }) {
  const { draft } = session.plan!;
  const index = focus.campaign!;
  const { days } = draft.campaigns[index];
  const { from, to } = lengthLimits(draft, index);
  const lengths = Array.from({ length: reach * 2 + 1 }, (_, i) => days - reach + i).filter((d) => d >= from && d <= to);
  const effects = useOptionEffects(session, lengths.filter((d) => d !== days).map((d) => ({ key: String(d), draft: setLength(draft, index, d) })));
  const start = campaignStarts(draft)[index];
  return (
    <EffectColumns
      height={height}
      items={lengths.map((d) => ({
        key: String(d), label: `${d} d`, name: plural(d, 'day'), effect: effects[d], now: d === days,
        onPick: () => focus.change(setLength(draft, index, d), index === draft.campaigns.length - 1 ? start + days - 1 : start),
      }))}
    />
  );
}

/** Length, order and removal of the run on show. */
export function RunControls({ session, focus }: { session: PlanSession; focus: Focus }) {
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
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <button type="button" className="icon-btn h-11 w-11 rounded-full" disabled={run.days <= from} aria-label="One day shorter" onClick={() => resize(run.days - 1)}><Minus className="h-5 w-5" /></button>
        <div className="text-center">
          <div className="text-2xl font-semibold tabular-nums leading-8 text-slate-900">{plural(run.days, 'day')}</div>
          <div className="text-[13px] text-slate-600">{day(start)} to {day(start + run.days - 1)}</div>
        </div>
        <button type="button" className="icon-btn h-11 w-11 rounded-full" disabled={run.days >= to} aria-label="One day longer" onClick={() => resize(run.days + 1)}><Plus className="h-5 w-5" /></button>
      </div>
      {run.days < shortest && !last && <p className="mt-1 text-center text-xs font-medium text-rose-700">The shortest run is {shortest} days</p>}
      <div className="mt-3 grid grid-cols-3 gap-1.5">
        <button type="button" className="btn btn-sm gap-1 px-1.5" disabled={index === 0} onClick={() => move(-1)}><ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />Earlier</button>
        <button type="button" className="btn btn-sm gap-1 px-1.5" disabled={last} onClick={() => move(1)}>Later<ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /></button>
        <button type="button" className="btn btn-sm gap-1 px-1.5" disabled={draft.campaigns.length < 2} onClick={() => focus.change(removeCampaign(draft, index), Math.max(0, start - 1))}><Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />Remove</button>
      </div>
    </div>
  );
}

/** Another product for the run on show. */
export function RunProduct({ session, focus, columns }: { session: PlanSession; focus: Focus; columns?: 2 | 3 }) {
  const { draft } = session.plan!;
  const index = focus.campaign!;
  return (
    <ProductChoice
      session={session}
      current={draft.campaigns[index].grade}
      options={session.grades.map((g) => ({ grade: g.id, draft: setCampaignGrade(draft, index, g.id) }))}
      columns={columns}
      onPick={(next) => focus.change(next, campaignStarts(draft)[index])}
    />
  );
}

/** The product's late orders, or what the changes did to its orders. */
export function ProductOrders({ session, view, most = 6, wide = false }: { session: PlanSession; view: ProductView; most?: number; wide?: boolean }) {
  const { productNames, plan } = session;
  const base = beforeOf(session);
  const mine = new Set(view.orders.map(orderKey));
  const moves = base ? orderMoves(base, plan!.result).filter((m) => mine.has(orderKey(m.order))) : [];
  const late = view.orders.filter(isLate).sort((a, b) => a.due_date.localeCompare(b.due_date));
  const status = (o: (typeof late)[number]) => (o.status === 'not_covered' ? 'Not covered' : o.status === 'late' ? `${plural(o.late_days ?? 0, 'day')} late` : 'On time');
  const rows = moves.length
    ? moves.map((m) => ({ order: m.order, text: status(m.order), was: m.before && status(m.before), tone: m.verdict === 'better' ? 'text-emerald-700' : 'text-rose-700' }))
    : late.map((order) => ({ order, text: status(order), was: null, tone: 'text-rose-700' }));
  return (
    <div>
      <h3 className="text-[13px] font-semibold text-slate-900">
        {moves.length ? `${plural(moves.length, 'order')} changed by you` : late.length ? `${plural(late.length, 'late order')}` : 'Every order is on time'}
      </h3>
      <ul className={`mt-1 text-[13px] ${wide ? 'grid grid-cols-1 gap-x-8 sm:grid-cols-2 lg:grid-cols-3' : ''}`}>
        {rows.slice(0, most).map(({ order, text, was, tone }) => (
          <li key={orderKey(order)} className="flex items-baseline justify-between gap-3 border-b border-slate-100 py-1.5">
            <span className="min-w-0">
              <span className="block truncate text-slate-900">{productNames[order.material_no] ?? order.material_no}</span>
              <span className="text-xs text-slate-600">{formatRounded(order.open_tons)} t, loads {formatShortDay(order.due_date)}</span>
            </span>
            <span className="shrink-0 text-right">
              <span className={`font-medium ${tone}`}>{text}</span>
              {was && <span className="block text-xs text-slate-500">was {was.toLowerCase()}</span>}
            </span>
          </li>
        ))}
      </ul>
      {rows.length > most && <p className="pt-1 text-xs text-slate-500">and {rows.length - most} more</p>}
    </div>
  );
}

/** A name on the product's own color. */
export function ProductBand({ session, group, children }: { session: PlanSession; group: string; children?: ReactNode }) {
  return (
    <div className="px-5 py-3.5" style={{ background: gradeColor(group), color: gradeInk(group) }}>
      <h2 className="text-lg font-semibold leading-6">{dispOf(group, session.grades)}</h2>
      {children && <div className="text-[13px] leading-5">{children}</div>}
    </div>
  );
}
