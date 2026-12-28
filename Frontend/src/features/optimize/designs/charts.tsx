import { useEffect, useId, useState, type ReactNode } from 'react';

import { AXIS, GRID } from '@/components/charts/theme';
import { formatRounded, formatShortDay, plural } from '@/lib/format';

import { gradeColor } from '../grades';
import { niceTop } from '../gantt/timeline';
import type { OptimizeResult } from '../types';
import type { ProductView } from './productView';

/** Orders on their loading date and orders past it, as in the Gantt of the plan page. */
export const READY = '#94a3b8';
export const LATE = '#dc2626';
export const BEFORE = '#334155';
/** room for the numbers of the axis above the top line */
export const HEAD = 8;
/** and under the lowest one */
const FOOT = 7;

export interface Axis {
  /** px left of the first day */
  gutter: number;
  dayW: number;
  /** the first day on show; the ones before it are left out */
  from?: number;
}

export type ShowHover = (event: { clientX: number; clientY: number }, content: ReactNode) => void;

export interface ChartProps {
  result: OptimizeResult;
  view: ProductView;
  /** the product before the planner's changes, dashed */
  before: ProductView | null;
  axis: Axis;
  height: number;
  /** the dates under the chart, for a chart that stands alone */
  dates?: boolean;
  /** days to point out: a run of the product */
  mark?: { from: number; days: number } | null;
  /** weekends and today are drawn behind the chart by the page it stands on */
  bare?: boolean;
  today?: number | null;
  /** the day with the least stock, to be named in the chart */
  lowest?: { day: number; tons: number } | null;
  /** the day under the pointer, shared by the charts on one axis */
  day: number | null;
  onDay: (day: number | null) => void;
  onHover: ShowHover;
  onLeave: () => void;
}

/** The width an element has, for charts that fill it: a ref for the element, its width, and the element once it is there. */
export function useWidth<T extends HTMLElement>(first = 900) {
  // the element itself, not a ref object: it may go and come back
  const [element, ref] = useState<T | null>(null);
  const [width, setWidth] = useState(first);
  useEffect(() => {
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return [ref, width, element] as const;
}

export function Key({ color, dashed, line, children }: { color: string; dashed?: boolean; line?: boolean; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {line || dashed
        ? <i className={`w-4 border-t-2 ${dashed ? 'border-dashed' : ''}`} style={{ borderColor: color }} aria-hidden="true" />
        : <i className="h-2.5 w-2.5 rounded-[2px]" style={{ background: color }} aria-hidden="true" />}
      {children}
    </span>
  );
}

/** Title and legend of a chart; it stays in view when the days scroll sideways. */
export function ChartHead({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="sticky left-0 flex w-fit max-w-full flex-wrap items-center gap-x-4 gap-y-1 pb-1">
      <h3 className="text-[13px] font-semibold text-slate-900">{title}</h3>
      <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-600">{children}</span>
    </div>
  );
}

/** Grid, axis numbers, weekends, crosshair and the pointer: the frame of every chart along the days. */
export function DayFrame({ result, axis, height, dates, mark, bare, today, ticks, y, day, onDay, onHover, onLeave, label, tip, children }: Omit<ChartProps, 'view' | 'before' | 'lowest'> & {
  ticks: number[];
  y: (tons: number) => number;
  label: string;
  tip: (day: number) => ReactNode;
  children: ReactNode;
}) {
  const { gutter, dayW, from = 0 } = axis;
  const width = result.days.length * dayW;
  const left = from * dayW;
  const clip = useId().replace(/:/g, '');
  /** too near to the first day, it takes the place of its date */
  const firstMonday = result.days.findIndex((d) => isMonday(d.iso));
  return (
    <svg
      width={gutter + width - left}
      height={height + (dates ? 16 : 0)}
      role="img"
      aria-label={label}
      className="block"
      onPointerMove={(event) => {
        const at = from + Math.floor((event.clientX - event.currentTarget.getBoundingClientRect().left - gutter) / dayW);
        if (at < from || at >= result.days.length) { onDay(null); onLeave(); return; }
        onDay(at);
        onHover(event, tip(at));
      }}
      onPointerLeave={() => { onDay(null); onLeave(); }}
    >
      {left > 0 && <clipPath id={clip}><rect x={left} width={width - left} y={0} height={height} /></clipPath>}
      <g transform={`translate(${gutter - left} 0)`}>
        {dates && result.days.map((d, i) => (i >= from && (isMonday(d.iso) || (i === 0 && firstMonday * dayW > 40)) ? (
          <text key={d.iso} x={(i + 0.5) * dayW} y={height + 11} textAnchor="middle" fontSize={11} fill="#475569">{Number(d.iso.slice(8)) < 8 || i === 0 || (i === firstMonday && firstMonday * dayW <= 40) ? formatShortDay(d.iso) : Number(d.iso.slice(8))}</text>
        ) : null))}
        {ticks.map((tick) => <text key={tick} x={left - 8} y={y(tick)} dy="0.32em" textAnchor="end" fontSize={11} fill="#475569" className="tabular-nums">{formatRounded(Math.abs(tick))}</text>)}
      </g>
      <g transform={`translate(${gutter - left} 0)`} clipPath={left > 0 ? `url(#${clip})` : undefined}>
        {!bare && result.days.map((d, i) => (d.wknd ? <rect key={d.iso} x={i * dayW} width={dayW} y={HEAD} height={height - HEAD} fill="#f8fafc" /> : null))}
        {mark && <rect x={mark.from * dayW} width={mark.days * dayW} y={HEAD} height={height - HEAD} fill="#bae0fd" opacity={0.45} />}
        {ticks.map((tick) => <line key={tick} x1={0} x2={width} y1={y(tick)} y2={y(tick)} stroke={tick === 0 ? AXIS : GRID} />)}
        {today != null && <line x1={today * dayW} x2={today * dayW} y1={HEAD - 4} y2={height} stroke="#0052a3" strokeWidth={1.5} />}
        {day !== null && <rect x={day * dayW} width={dayW} y={HEAD} height={height - HEAD} fill="#0f172a" opacity={0.06} />}
        {children}
      </g>
    </svg>
  );
}

export const isMonday = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay() === 1;

const TipRow = ({ name, value }: { name: string; value: string }) => (
  <div className="flex justify-between gap-5"><span>{name}</span><span className="font-medium tabular-nums text-slate-900">{value}</span></div>
);

/** A column with a rounded end, standing on (or hanging from) the zero line. */
function column(x: number, w: number, from: number, to: number): string {
  const r = Math.min(3, w / 2, Math.abs(to - from));
  const s = to < from ? 1 : -1;
  return `M${x} ${from}V${to + s * r}Q${x} ${to} ${x + r} ${to}H${x + w - r}Q${x + w} ${to} ${x + w} ${to + s * r}V${from}Z`;
}

const columnWidth = (dayW: number) => Math.min(20, Math.max(3, dayW - 3));

/** Waiting orders as columns that hang from zero, and what waited before the changes. */
export function WaitingMarks({ values, before, y, dayW }: { values: number[]; before: number[] | null; y: (tons: number) => number; dayW: number }) {
  const w = columnWidth(dayW);
  // only where something waited: elsewhere the line would lie on the axis
  const steps = (of: number[]) => of.map((v, i) => {
    if (v <= 0) return '';
    const from = of[i - 1] > 0 ? 'L' : `M${i * dayW} ${y(0)}L`;
    return `${from}${i * dayW} ${y(-v).toFixed(1)}H${(i + 1) * dayW}${of[i + 1] > 0 ? '' : `V${y(0)}`}`;
  }).join('');
  return (
    <>
      {/* few tons are still seen */}
      {values.map((v, i) => (v > 0 ? <path key={i} d={column((i + 0.5) * dayW - w / 2, w, y(0), Math.max(y(-v), y(0) + 2.5))} fill={LATE} /> : null))}
      {before && <path d={steps(before)} fill="none" stroke={BEFORE} strokeWidth={1.5} strokeDasharray="4 3" />}
    </>
  );
}

/** The stock as a line, the waiting orders under it, and both before the changes. */
export function StockMarks({ view, before, y, dayW }: { view: ProductView; before: ProductView | null; y: (tons: number) => number; dayW: number }) {
  const mid = (i: number) => (i + 0.5) * dayW;
  const line = (values: number[]) => values.map((v, i) => `${i ? 'L' : 'M'}${mid(i).toFixed(1)} ${y(v).toFixed(1)}`).join('');
  return (
    <>
      <path d={`${line(view.stock)}L${mid(view.stock.length - 1)} ${y(0)}L${mid(0)} ${y(0)}Z`} fill={gradeColor(view.group)} opacity={0.14} />
      {view.minStock > 0 && <line x1={0} x2={view.stock.length * dayW} y1={y(view.minStock)} y2={y(view.minStock)} stroke="#64748b" strokeWidth={1.5} strokeDasharray="6 4" />}
      <WaitingMarks values={view.waiting} before={before?.waiting ?? null} y={y} dayW={dayW} />
      {before && <path d={line(before.stock)} fill="none" stroke={BEFORE} strokeWidth={1.5} strokeDasharray="4 3" opacity={0.7} />}
      <path d={line(view.stock)} fill="none" stroke={gradeColor(view.group)} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
    </>
  );
}

/** Stock above the line, orders that wait for it below: one scale in tons. */
export function StockChart(props: ChartProps) {
  const { result, view, before, lowest, axis: { dayW, from = 0 }, height } = props;
  const top = niceTop(Math.max(view.minStock, ...view.stock, ...(before?.stock ?? [])));
  const most = Math.max(0, ...view.waiting, ...(before?.waiting ?? []));
  const bottom = most > 0 ? niceTop(most) : 0;
  const y = (tons: number) => HEAD + ((top - tons) / (top + bottom)) * (height - HEAD - FOOT);
  // a side that takes less than a line of text has no number of its own
  const ticks = [top, 0, -bottom].filter((t, i, all) => all.indexOf(t) === i && (t === 0 || Math.abs(y(t) - y(0)) > 12));
  return (
    <DayFrame
      {...props} ticks={ticks} y={y}
      label={`Stock of ${view.group} and orders waiting, day by day`}
      tip={(d) => (
        <>
          <div className="font-semibold text-slate-900">{formatShortDay(result.days[d].iso)}</div>
          <TipRow name="In stock" value={`${formatRounded(view.stock[d])} t`} />
          <TipRow name="Orders waiting" value={`${formatRounded(view.waiting[d])} t`} />
          {before && <TipRow name="Waiting before" value={`${formatRounded(before.waiting[d])} t`} />}
          <TipRow name="Made this day" value={`${formatRounded(view.made[d])} t`} />
          <TipRow name="Minimum stock" value={`${formatRounded(view.minStock)} t`} />
          {lowest !== undefined && view.stock[d] > 0.5 && view.waiting[d] > 0.5 && <div className="max-w-56 text-slate-500">The stock is other types of {view.group} than the orders wait for</div>}
        </>
      )}
    >
      <StockMarks view={view} before={before} y={y} dayW={dayW} />
      {lowest && <LowestMark x={(lowest.day + 0.5) * dayW} y={y(lowest.tons)} left={from * dayW} width={result.days.length * dayW} text={`Lowest ${formatRounded(lowest.tons)} t, ${formatShortDay(result.days[lowest.day].iso)}`} />}
    </DayFrame>
  );
}

/** A ring on the lowest point, and its tons and date over it. */
function LowestMark({ x, y, left, width, text }: { x: number; y: number; left: number; width: number; text: string }) {
  const half = text.length * 3.2;
  return (
    <g>
      <circle cx={x} cy={y} r={4} fill="#ffffff" stroke="#0f172a" strokeWidth={2} />
      <text x={Math.max(left + half, Math.min(width - half, x))} y={y - 10} textAnchor="middle" fontSize={12} fontWeight={600} fill="#0f172a" stroke="#ffffff" strokeWidth={4} strokeLinejoin="round" paintOrder="stroke">{text}</text>
    </g>
  );
}

export function StockKeys({ view, before }: { view: ProductView; before: boolean }) {
  return (
    <>
      <Key color={gradeColor(view.group)} line>In stock</Key>
      <Key color={LATE}>Orders waiting for it</Key>
      {view.minStock > 0 && <Key color="#64748b" dashed>Minimum stock, {formatRounded(view.minStock)} t</Key>}
      {before && <Key color={BEFORE} dashed>Before your changes</Key>}
    </>
  );
}

/** Tons to load per day: ready in time, or not. */
export function DueChart(props: ChartProps & { names: Record<string, string> }) {
  const { result, view, axis: { dayW }, height, names } = props;
  const top = niceTop(Math.max(...view.due.map((d) => d.onTime + d.late)));
  const y = (tons: number) => HEAD + (1 - tons / top) * (height - HEAD - FOOT);
  const w = columnWidth(dayW);
  return (
    <DayFrame
      {...props} ticks={[top, 0]} y={y}
      label={`Orders of ${view.group} by loading date`}
      tip={(d) => {
        const { orders } = view.due[d];
        return (
          <>
            <div className="font-semibold text-slate-900">{formatShortDay(result.days[d].iso)}: {orders.length ? `${plural(orders.length, 'order')} to load` : 'nothing to load'}</div>
            {orders.slice(0, 6).map((o) => (
              <TipRow key={`${o.order_no}/${o.item_no}`} name={`${names[o.material_no] ?? o.material_no}, ${formatRounded(o.open_tons)} t`}
                value={o.status === 'late' ? `${plural(o.late_days ?? 0, 'day')} late` : o.status === 'not_covered' ? 'not covered' : 'on time'} />
            ))}
            {orders.length > 6 && <div>and {orders.length - 6} more</div>}
          </>
        );
      }}
    >
      {view.due.map((d, i) => {
        const x = (i + 0.5) * dayW - w / 2;
        const gap = d.onTime > 0 && d.late > 0 ? 2 : 0;
        return (
          <g key={i}>
            {d.onTime > 0 && <path d={column(x, w, y(0), y(d.onTime))} fill={READY} />}
            {d.late > 0 && <path d={column(x, w, y(d.onTime) - gap, Math.min(y(d.onTime) - gap - 1, y(d.onTime + d.late)))} fill={LATE} />}
          </g>
        );
      })}
    </DayFrame>
  );
}

export const DueKeys = () => <><Key color={READY}>Ready on time</Key><Key color={LATE}>Late or not covered</Key></>;

/** Tons so far: where the orders run ahead of the supply, something ships late. */
export function SupplyChart(props: ChartProps) {
  const { result, view, before, axis: { dayW }, height } = props;
  const top = niceTop(Math.max(...view.available, ...view.needed, ...(before?.available ?? [])));
  const y = (tons: number) => HEAD + (1 - tons / top) * (height - HEAD - FOOT);
  const steps = (values: number[]) => values.map((v, i) => `${i ? 'L' : 'M'}${i * dayW} ${y(v).toFixed(1)}H${(i + 1) * dayW}`).join('');
  return (
    <DayFrame
      {...props} ticks={[top, top / 2, 0]} y={y}
      label={`Tons of ${view.group} available and ordered so far`}
      tip={(d) => (
        <>
          <div className="font-semibold text-slate-900">Up to {formatShortDay(result.days[d].iso)}</div>
          <TipRow name="Available" value={`${formatRounded(view.available[d])} t`} />
          <TipRow name="Ordered" value={`${formatRounded(view.needed[d])} t`} />
          {before && <TipRow name="Available before" value={`${formatRounded(before.available[d])} t`} />}
        </>
      )}
    >
      {view.available.map((have, i) => (view.needed[i] > have
        ? <rect key={i} x={i * dayW} width={dayW + 0.3} y={y(view.needed[i])} height={y(have) - y(view.needed[i])} fill={LATE} opacity={0.18} /> : null))}
      {before && <path d={steps(before.available)} fill="none" stroke={BEFORE} strokeWidth={1.5} strokeDasharray="4 3" />}
      <path d={steps(view.available)} fill="none" stroke={gradeColor(view.group)} strokeWidth={2} strokeLinejoin="round" />
      <path d={steps(view.needed)} fill="none" stroke="#0f172a" strokeWidth={2} strokeLinejoin="round" />
    </DayFrame>
  );
}

export function SupplyKeys({ view, before }: { view: ProductView; before: boolean }) {
  return (
    <>
      <Key color={gradeColor(view.group)} line>Available: stock and output out of QC</Key>
      <Key color="#0f172a" line>Ordered</Key>
      {before && <Key color={BEFORE} dashed>Available before</Key>}
    </>
  );
}
