import type { ReactNode } from 'react';

import { formatRounded, formatShortDay, plural, signed } from '@/lib/format';

import { Segmented } from '@/components/ui/Segmented';

import { BEFORE, DayFrame, HEAD, Key, LATE, StockMarks, WaitingMarks, type ChartProps } from '../../designs/charts';
import { beforeOf } from '../../designs/parts';
import { productView, type ProductView } from '../../designs/productView';
import { niceTop } from '../../gantt/timeline';
import { dispOf, gradeColor, gradeInk } from '../../grades';
import { campaignStarts } from '../../manualPlan';
import type { PlanSession } from '../../PlanSession';
import type { GradeMeta } from '../../types';
import { firstRunOf, useToday, type Pick } from '../pick';
import { dates } from '../words';

/** Two lines of text beside a row */
const LOWEST_ROW = 38;
const UNDER = 6;
const LINE_EVERY = 1000;

const Swatch = ({ group }: { group: string }) => <span className="h-3 w-3 shrink-0 rounded-[3px]" style={{ background: gradeColor(group) }} aria-hidden="true" />;

/** One day of every product: what is in stock and what waits. */
function DayOfAll({ views, before, grades, title, day, on }: { views: ProductView[]; before: ProductView[] | null; grades: GradeMeta[]; title: string; day: number; on: string }) {
  const cell = 'pl-4 text-right tabular-nums';
  return (
    <table className="text-xs">
      <thead><tr className="text-slate-600"><th className="text-left font-semibold text-slate-900">{title}</th><th className={`${cell} font-normal`}>In stock</th><th className={`${cell} font-normal`}>Waiting</th></tr></thead>
      <tbody>
        {views.map((view, i) => {
          const waits = Math.round(view.waiting[day]);
          const by = before ? waits - Math.round(before[i].waiting[day]) : 0;
          return (
            <tr key={view.group} className={view.group === on ? 'font-semibold text-slate-900' : 'text-slate-800'}>
              <td><span className="flex items-center gap-1.5"><Swatch group={view.group} />{dispOf(view.group, grades)}</span></td>
              <td className={cell}>{formatRounded(view.stock[day])} t</td>
              <td className={`${cell} ${waits > 0 ? 'text-rose-700' : ''}`}>{formatRounded(waits)} t{by !== 0 && ` (${signed(by)})`}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Did the changes do something to it? */
const differ = (a: ProductView, b: ProductView) => a.stock.some((tons, day) => Math.abs(tons - b.stock[day]) >= 1 || Math.abs(a.waiting[day] - b.waiting[day]) >= 1);

type DayAxis = Omit<ChartProps, 'result' | 'view' | 'before' | 'height' | 'mark' | 'lowest'>;
type AllProps = { session: PlanSession; pick: Pick; height: number } & DayAxis;

const NAME_H = 13;
/** a letter of a name in a layer, in px */
const LETTER = 6.6;

interface Layer {
  view: ProductView;
  /** the tons under it, and with it, day by day */
  low: number[];
  high: number[];
}

/** The stock of every product on top of each other: the last product is at the bottom, as in the list beside it. */
function layersOf(views: ProductView[]): Layer[] {
  let low = views[0]?.stock.map(() => 0) ?? [];
  return [...views].reverse().map((view) => {
    const layer = { view, low, high: low.map((tons, day) => tons + view.stock[day]) };
    low = layer.high;
    return layer;
  }).reverse();
}

/** The day around which a layer has room for its name, and the height of the name there; null where there is none. */
function placeOfName(layer: Layer, name: string, y: (tons: number) => number, dayW: number, from: number): { day: number; at: number } | null {
  const half = Math.ceil((name.length * LETTER + 8) / dayW / 2);
  let best: { day: number; at: number; room: number } | null = null;
  for (let day = from + half; day < layer.low.length - half; day += 1) {
    const days = Array.from({ length: 2 * half + 1 }, (_, i) => day - half + i);
    const [top, bottom] = [Math.max(...days.map((d) => y(layer.high[d]))), Math.min(...days.map((d) => y(layer.low[d])))];
    if (bottom - top > (best?.room ?? NAME_H)) best = { day, at: (top + bottom) / 2, room: bottom - top };
  }
  return best;
}

/** Everything in stock in one chart, a layer for each product, and all waiting orders under it. */
function AllInOne({ session, pick, height, ...chart }: AllProps) {
  const { plan, grades } = session;
  const { result } = plan!;
  const base = beforeOf(session);
  const views = grades.map((g) => productView(result, g.id));
  const befores = base && grades.map((g) => productView(base, g.id));
  const every = productView(result, null);
  const old = base && productView(base, null);
  const was = old && differ(every, old) ? old : null;
  const { dayW, from = 0 } = chart.axis;
  const top = niceTop(Math.max(...every.stock, ...(was?.stock ?? [])));
  const most = Math.max(0, ...every.waiting, ...(was?.waiting ?? []));
  const bottom = most > 0 ? niceTop(most) : 0;
  const y = (tons: number) => HEAD + ((top - tons) / (top + bottom)) * (height - HEAD - UNDER);
  const mid = (day: number) => (day + 0.5) * dayW;
  const line = (values: number[]) => values.map((v, day) => `${mid(day).toFixed(1)} ${y(v).toFixed(1)}`).join('L');
  const chosen = pick.overview || pick.cleaning ? null : pick.group;
  const layers = layersOf(views);
  return (
    <DayFrame
      {...chart} result={result} height={height} y={y}
      ticks={[top, top / 2, 0, -bottom].filter((t, i, all) => all.indexOf(t) === i && (t === 0 || Math.abs(y(t) - y(0)) > 12))}
      label="Stock of all products together and orders waiting, day by day"
      tip={(day) => <DayOfAll views={views} before={befores} grades={grades} title={formatShortDay(result.days[day].iso)} day={day} on={chosen ?? ''} />}
    >
      {layers.map(({ view, low, high }) => (
        <path key={view.group} d={`M${line(high)}L${line(low).split('L').reverse().join('L')}Z`} fill={chosen && view.group !== chosen ? `color-mix(in srgb, ${gradeColor(view.group)} 32%, white)` : gradeColor(view.group)} stroke="#ffffff" strokeWidth={1.5} strokeLinejoin="round" />
      ))}
      <line x1={0} x2={result.days.length * dayW} y1={y(0)} y2={y(0)} stroke="#94a3b8" />
      <WaitingMarks values={every.waiting} before={was?.waiting ?? null} y={y} dayW={dayW} />
      {was && <path d={`M${line(was.stock)}`} fill="none" stroke={BEFORE} strokeWidth={1.5} strokeDasharray="4 3" />}
      {layers.map((layer) => {
        const name = dispOf(layer.view.group, grades);
        const place = placeOfName(layer, name, y, dayW, from);
        return place && <text key={name} x={mid(place.day)} y={place.at} dy="0.35em" textAnchor="middle" fontSize={11.5} fontWeight={600} fill={chosen && layer.view.group !== chosen ? '#0f172a' : gradeInk(layer.view.group)}>{name}</text>;
      })}
    </DayFrame>
  );
}

const SHAPES = [
  { id: 'one', label: 'In one chart', hint: 'The stock of all products on top of each other' },
  { id: 'each', label: 'One by one', hint: 'A chart for each product, on one scale' },
] as const;

/** Stock and waiting orders of every product: in one chart, or one under the other. */
export function AllCharts({ heights, ...props }: Omit<AllProps, 'height'> & { heights: { one: number; each: number } }) {
  const { session, pick } = props;
  const { together } = pick;
  return (
    <>
      <div className="sticky left-0 z-10 w-max max-w-full space-y-1.5 bg-white pb-1.5 pr-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <h3 className="text-[13px] font-semibold text-slate-900">Stock of all products, tons</h3>
          <Segmented<'one' | 'each'> label="Show the stock" options={SHAPES} value={together ? 'one' : 'each'} onChange={(shape) => pick.setTogether(shape === 'one')} />
          <span className="flex flex-wrap gap-x-3 text-xs text-slate-600">
            <Key color={LATE}>Orders waiting</Key>
            {beforeOf(session) && <Key color={BEFORE} dashed>Before your changes</Key>}
          </span>
        </div>
        {together && <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-600">{session.grades.map(({ id }) => <Key key={id} color={gradeColor(id)}>{dispOf(id, session.grades)}</Key>)}</p>}
      </div>
      {together ? <AllInOne {...props} height={heights.one} /> : <OneByOne {...props} height={heights.each} />}
    </>
  );
}

/** Stock and waiting orders of every product, one under the other on the same days. All rows have one scale: a row is as high as its product needs. `height`: of all rows, about. */
function OneByOne({ session, pick, height, ...chart }: AllProps) {
  const { plan, grades } = session;
  const { result } = plan!;
  const base = beforeOf(session);
  const views = grades.map((g) => productView(result, g.id));
  const befores = base && grades.map((g) => productView(base, g.id));
  const { gutter, dayW } = chart.axis;
  const rows = views.map((view, i) => ({
    // only the products that the changes did something to have a line from before
    view, before: befores && differ(view, befores[i]) ? befores[i] : null,
    top: Math.max(0, ...view.stock, ...(befores?.[i].stock ?? [])),
    bottom: Math.max(0, ...view.waiting, ...(befores?.[i].waiting ?? [])),
  }));
  const tons = rows.reduce((sum, row) => sum + row.top + row.bottom, 0);
  const perTon = Math.max(0, height - rows.length * (HEAD + UNDER)) / Math.max(1, tons);
  return (
    <div>
      {rows.map(({ view, before, top, bottom }, i) => {
        const name = dispOf(view.group, grades);
        const h = Math.max(LOWEST_ROW, Math.round(HEAD + (top + bottom) * perTon + UNDER));
        const zero = h - UNDER - bottom * perTon;
        const y = (value: number) => zero - value * perTon;
        const lines = Array.from({ length: Math.floor(top / LINE_EVERY) }, (_, n) => (n + 1) * LINE_EVERY);
        const on = !pick.overview && !pick.cleaning && pick.group === view.group;
        const right = result.days.length * dayW;
        return (
          <div key={view.group} className={`relative ${i ? 'border-t border-slate-200' : ''}`}>
            {/* it stays in view when the days scroll sideways */}
            <button
              type="button" onClick={() => pick.selectGroup(view.group)} title={`Only ${name}`}
              aria-label={`${name}, ${view.lateTons > 0.5 ? `${formatRounded(view.lateTons)} t late` : 'on time'}: show only this product`}
              className={`group sticky left-0 z-10 block pl-2 text-left focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ube-600 ${on ? 'bg-ube-100' : 'bg-white'}`}
              style={{ width: gutter - 2, height: h, marginBottom: -h, boxShadow: `inset 4px 0 0 ${gradeColor(view.group)}` }}
            >
              <span className="block truncate text-[11px] font-semibold leading-4 text-slate-900 group-hover:underline">{name}</span>
              <span className={`block truncate text-[11px] leading-[14px] tabular-nums ${view.lateTons > 0.5 ? 'font-medium text-rose-700' : 'text-slate-700'}`}>{view.lateTons > 0.5 ? `${formatRounded(view.lateTons)} t late` : view.orders.length ? 'on time' : 'no orders'}</span>
            </button>
            <DayFrame
              {...chart} result={result} height={h} dates={chart.dates && i === rows.length - 1} ticks={[]} y={y}
              label={`Stock of ${name} and orders waiting, day by day`}
              tip={(day) => <DayOfAll views={views} before={befores} grades={grades} title={formatShortDay(result.days[day].iso)} day={day} on={view.group} />}
            >
              {lines.map((value) => <line key={value} x1={0} x2={right} y1={y(value)} y2={y(value)} stroke="#e2e8f0" />)}
              <line x1={0} x2={right} y1={zero} y2={zero} stroke="#94a3b8" />
              <StockMarks view={view} before={before} y={y} dayW={dayW} />
              {lines.map((value) => <text key={value} x={right - 4} y={y(value) < 13 ? y(value) + 12 : y(value) - 3} textAnchor="end" fontSize={11} fill="#475569" stroke="#ffffff" strokeWidth={3} strokeLinejoin="round" paintOrder="stroke">{formatRounded(value)} t</text>)}
            </DayFrame>
          </div>
        );
      })}
    </div>
  );
}

/** The panel while no product is chosen: every product in a line, and all of them together. */
export function AllPanel({ session, pick, extra }: { session: PlanSession; pick: Pick; /** under the table */ extra?: ReactNode }) {
  const { grades, plan } = session;
  const { draft, result } = plan!;
  const today = useToday(session);
  const base = beforeOf(session);
  const starts = campaignStarts(draft);
  const every = productView(result, null);
  const change = (now: ProductView, group: string | null) => (base ? Math.round(now.lateTons) - Math.round(productView(base, group).lateTons) : 0);
  const late = (view: ProductView, group: string | null) => {
    const by = change(view, group);
    return <>{formatRounded(view.lateTons)}{by !== 0 && <span className={`block text-xs font-normal leading-4 ${by > 0 ? 'text-rose-700' : 'text-emerald-800'}`}>{signed(by)}</span>}</>;
  };
  function nextRun(group: string): string {
    const index = firstRunOf(draft, group, today);
    if (index === null) return 'none';
    const [from, to] = [starts[index], starts[index] + draft.campaigns[index].days - 1];
    if (today !== null && to < today) return 'none left';
    return today !== null && from <= today ? `until ${formatShortDay(result.days[to].iso)}` : dates(result, from, to);
  }
  return (
    <>
      <header className="border-b border-slate-200 bg-slate-50 px-5 py-3.5">
        <h2 className="text-lg font-semibold leading-6 text-slate-900">All products</h2>
        <p className="text-[13px] leading-5 text-slate-800">
          {every.lateTons < 0.5 ? `All ${plural(every.orders.length, 'order')} on time` : <><span className="font-semibold">{formatRounded(every.lateTons)} t late</span>, {every.orders.length - every.onTime} of {plural(every.orders.length, 'order')}</>}
        </p>
      </header>
      <div className="space-y-4 p-5">
        <div className="-mx-2">
          <table className="w-full text-[13px] tabular-nums" aria-label="All products">
            <thead>
              <tr className="border-b border-slate-300 text-xs text-slate-700 [&>th]:px-2 [&>th]:pb-1.5 [&>th]:align-bottom [&>th]:font-medium">
                <th className="text-left">Product</th><th className="text-right">Late, t</th><th className="text-right">Late orders</th><th className="text-right">Next run</th>
              </tr>
            </thead>
            <tbody>
              {grades.map(({ id }) => {
                const view = productView(result, id);
                return (
                  <tr key={id} className="cursor-pointer border-b border-slate-100 align-top hover:bg-slate-50 [&>td]:px-2 [&>td]:py-1.5" onClick={() => pick.selectGroup(id)}>
                    <td><button type="button" className="inline-flex items-center gap-2 whitespace-nowrap rounded font-medium text-slate-900 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ube-600"><Swatch group={id} />{dispOf(id, grades)}</button></td>
                    <td className={`text-right ${view.lateTons > 0.5 ? 'font-semibold text-slate-900' : 'text-slate-600'}`}>{late(view, id)}</td>
                    <td className="whitespace-nowrap text-right text-slate-800">{view.orders.length - view.onTime} of {view.orders.length}</td>
                    <td className="whitespace-nowrap text-right text-slate-800">{nextRun(id)}</td>
                  </tr>
                );
              })}
              <tr className="align-top font-semibold text-slate-900 [&>td]:px-2 [&>td]:py-1.5">
                <td>Together</td><td className="text-right">{late(every, null)}</td><td className="whitespace-nowrap text-right">{every.orders.length - every.onTime} of {every.orders.length}</td><td />
              </tr>
            </tbody>
          </table>
        </div>
        <p className="text-[13px] leading-5 text-slate-700">Click a product to see only that one. Click a run in the plan to change it, and all products stay in view.</p>
        {extra}
      </div>
    </>
  );
}
