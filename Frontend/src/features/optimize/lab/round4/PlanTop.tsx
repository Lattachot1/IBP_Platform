import { useCallback, useState, type ReactNode } from 'react';
import { AlertTriangle, Check, ChevronDown, Wrench } from 'lucide-react';

import { Delta } from '@/components/ui/Delta';
import { FIGURES, compareFigure, figuresOf, type PlanFigures } from '@/features/plans/figures';
import type { Economics } from '@/features/prices/api';
import { todayIso } from '@/lib/dates';
import { formatRounded, plural, signedUsd } from '@/lib/format';

import { Layer, type Anchor } from '../../designs/Layer';
import { beforeOf } from '../../designs/parts';
import { dispOf, gradeColor } from '../../grades';
import type { PlanSession } from '../../PlanSession';
import { cleaningsOf, dayOfPlan, nextCleaning, nowAndNext, worstProducts, type RunFact } from '../facts';
import type { Pick } from '../pick';
import { reactorsOf } from '../reactors';
import { changeWords, dates, ruleLines, type ChangeWords, type RuleLine } from '../words';
import { FixIt, useFixes } from './FixIt';
import { OutputTable } from './OutputTable';
import type { Planner } from './usePlanner';

const anchorOf = (element: Element): Anchor => {
  const { left, right, top, bottom } = element.getBoundingClientRect();
  return { left, right, top, bottom };
};

/** In the words of the plant, and short. */
export const LABELS: Partial<Record<keyof PlanFigures, string>> = { lateTons: 'Late orders', production: 'Production', forecastShort: 'Forecast not produced', changeovers: 'Product changes', margin: 'Margin' };

/** One of the things to know today; a click shows it on the plan. */
function Fact({ label, mark, title, note, children, onClick }: { label: string; mark: string; title: string; /** after the title, in smaller letters */ note?: string; children: ReactNode; onClick?: () => void }) {
  return (
    <button
      type="button"
      disabled={!onClick}
      onClick={onClick}
      className="flex min-w-0 items-center gap-3 bg-white px-4 py-3 text-left enabled:hover:bg-slate-50 sm:px-5 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ube-600"
    >
      <span className={`h-11 w-1.5 shrink-0 rounded-full ${mark === 'cleaning' ? 'cleaning' : ''}`} style={mark === 'cleaning' ? undefined : { background: mark }} aria-hidden="true" />
      <span className="min-w-0">
        <span className="block text-xs leading-4 text-slate-700">{label}</span>
        <span className="block truncate text-[15px] font-semibold leading-5 text-slate-900">{title}{note && <span className="text-[13px] font-normal text-slate-700"> {note}</span>}</span>
        <span className="block text-[13px] leading-[18px] text-slate-700 xl:truncate">{children}</span>
      </span>
    </button>
  );
}

/** The late orders of a product are under the plan. */
const showOrders = () => window.requestAnimationFrame(() => document.querySelector('[aria-label="Orders of the product"]')?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' }));

const onReactors = (names: string) => (names ? `on ${names}` : undefined);

/** What the plant does now, and on which reactors, what comes next, the next cleaning, and the product with the most late tons. */
function Today({ session, pick }: { session: PlanSession; pick: Pick }) {
  const { grades, origin, rules } = session;
  const { draft, result } = session.plan!;
  const day = dayOfPlan(result, todayIso());
  const { now, next } = nowAndNext(draft, day);
  const cleanings = cleaningsOf({ result, origin, rules });
  const cleaning = nextCleaning(cleanings, day);
  const [worst] = worstProducts(result, grades.map((g) => g.id));
  const run = (fact: RunFact | null, label: string, sub: (fact: RunFact) => string, none: string) => (fact
    ? <Fact label={label} mark={gradeColor(fact.grade)} title={dispOf(fact.grade, grades)} note={onReactors(fact === now && day !== null ? reactorsOf(result, day, day) : reactorsOf(result, fact.from, fact.to))} onClick={() => pick.selectRun(fact.index)}>{sub(fact)}</Fact>
    : <Fact label={label} mark="#cbd5e1" title={none}>The plan ends here</Fact>);
  const until = (fact: RunFact) => `until ${dates(result, fact.to, fact.to)}, ${day === null ? plural(fact.to - fact.from + 1, 'day') : fact.to === day ? 'today is the last day' : `${plural(fact.to - day, 'more day')}`}`;
  return (
    <>
      {run(now, day === null ? 'First in the plan' : 'Making now', until, 'Nothing')}
      {run(next, 'After that', (fact) => `${dates(result, fact.from, fact.to)}, ${plural(fact.to - fact.from + 1, 'day')}`, 'Nothing')}
      {cleaning ? (
        <Fact
          label={cleaning.from <= (day ?? -1) ? 'Cleaning now' : 'Next cleaning'} mark="cleaning" title={cleaning.pair}
          onClick={() => pick.selectCleaning(cleaning.pair, cleanings.filter((c) => c.pair === cleaning.pair).indexOf(cleaning))}
        >
          {dates(result, cleaning.from, cleaning.to)}, after {plural(cleaning.after, 'day')} of work
        </Fact>
      ) : <Fact label="Next cleaning" mark="#cbd5e1" title="None">in this plan</Fact>}
      {worst ? (
        <Fact label="Most late orders" mark={gradeColor(worst.view.group)} title={`${dispOf(worst.view.group, grades)}, ${formatRounded(worst.view.lateTons)} t`} onClick={() => { pick.selectGroup(worst.view.group); showOrders(); }}>
          {plural(worst.view.orders.length - worst.view.onTime, 'order')} wait {dates(result, worst.span.from, worst.span.to)}
        </Fact>
      ) : <Fact label="Late orders" mark="#cbd5e1" title="None">Every order is ready in time</Fact>}
    </>
  );
}

const MOST_LINES = 3;
/** a margin that differs by less is the same */
const SMALL_USD = 1000;

/** A change of the margin too small to call better or worse: without it, the last change alone would seem to be the whole story. */
function SmallMargin({ before, after }: { before: PlanFigures; after: PlanFigures }) {
  const change = (after.margin ?? 0) - (before.margin ?? 0);
  if (before.margin === null || Math.abs(change) < SMALL_USD) return null;
  return <span className="text-xs tabular-nums text-slate-700">{signedUsd(change)}</span>;
}

/** One column of the receipt: three lines, or two and a link to the rest. */
function Column({ title, tone = 'text-slate-900', action, lines, more, onMore }: {
  title: ReactNode; tone?: string; lines: ReactNode[];
  /** a button beside the title */
  action?: ReactNode;
  /** the words of the link; without them everything is here */
  more: string | null;
  onMore: (element: Element) => void;
}) {
  return (
    <div className="min-w-0 bg-white px-5 py-2.5">
      <div className="flex items-center gap-2"><h3 className={`flex items-center gap-1.5 text-[13px] font-semibold leading-5 ${tone}`}>{title}</h3>{action}</div>
      <ul className="text-[13px] leading-[18px] text-slate-700">{lines.slice(0, more ? MOST_LINES - 1 : MOST_LINES).map((line, i) => <li key={i} className="max-xl:line-clamp-2 xl:truncate">{line}</li>)}</ul>
      {more && <button type="button" className="link block text-[13px] leading-[18px]" onClick={(event) => onMore(event.currentTarget)}>{more}</button>}
    </div>
  );
}

const allOf = (shown: number, all: number) => (shown < all || all > MOST_LINES ? `Show all ${all}` : null);

/** An order the changes moved: what it is on the left, how late it is on the right. */
const orderLine = (o: ChangeWords['worse'][number]) => (
  <span className="flex gap-3">
    <span className="min-w-0 font-medium text-slate-900 xl:truncate">{o.what}</span>
    <span className="ml-auto shrink-0 tabular-nums">{o.now}{o.turned ? '' : `, was ${o.was}`}</span>
  </span>
);

/** The broken rules for the strip: with what is allowed instead if there is room for it. */
function ruleColumn(broken: RuleLine[]): { lines: string[]; more: string | null } {
  const all = broken.flatMap((rule) => [rule.text, ...rule.hints]);
  if (all.length <= MOST_LINES) return { lines: all, more: null };
  return { lines: broken.map((rule) => rule.text), more: broken.length > MOST_LINES - 1 ? `Show all ${broken.length}` : 'Show what is allowed' };
}

function orderTitle({ worse, better, lost, won }: ChangeWords): string {
  if (!worse.length && !better.length) return 'No order gets later or earlier';
  const parts = [
    lost && `${plural(lost, 'order')} late now`, won && `${plural(won, 'order')} on time again`,
    worse.length > lost && `${plural(worse.length - lost, 'order')} later`, better.length > won && `${plural(better.length - won, 'order')} earlier`,
  ].filter(Boolean);
  return parts.join(', ');
}

/** The figures of the plan; under them today's facts, or what the changes on the page did. */
export function PlanTop({ session, pick, planner, economics, children }: { session: PlanSession; pick: Pick; planner: Planner; economics: Economics | null; children?: ReactNode }) {
  const { grades, rules } = session;
  const { result, error } = session.plan!;
  const base = beforeOf(session);
  const now = figuresOf(result, economics);
  const then = base && figuresOf(base, economics);
  const [open, setOpen] = useState<{ what: 'late' | 'output' | 'changes' | 'fix'; anchor: Anchor } | null>(null);
  const close = useCallback(() => setOpen(null), []);
  const words = changeWords(session, grades);
  const broken = ruleLines(result, rules, grades);
  const fixes = useFixes(session, planner, broken.length > 0);
  const worst = worstProducts(result, grades.map((g) => g.id));
  const more = (element: Element) => setOpen({ what: 'changes', anchor: anchorOf(element) });
  const orders = words ? [...words.worse, ...words.better].sort((a, b) => Number(b.turned) - Number(a.turned)) : [];
  /** a click on some of the figures shows what is behind them */
  const behind = (key: keyof PlanFigures) => (key === 'lateTons' && worst.length ? { what: 'late', hint: 'Late tons of each product' } as const
    : key === 'production' || key === 'margin' ? { what: 'output', hint: 'Tons and margin of each product' } as const : null);
  const news = orders.some((o) => o.turned) ? orders.filter((o) => o.turned) : orders;
  // what is gone is easy to miss on the plan
  const planLines = (words?.plan ?? []).map((line, i) => (i < words!.gone ? <span key={line} className="font-medium text-rose-800">{line}</span> : line));

  return (
    <section className="card" aria-label="Figures of the plan">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-3">
        <dl className="grid flex-1 grid-cols-2 gap-x-8 gap-y-3 max-xl:basis-full sm:flex sm:flex-wrap sm:items-start sm:gap-x-5">
          <div className="col-span-2 min-w-36 flex-1 sm:max-w-[230px]">
            <dt className="text-[13px] leading-4 text-slate-700">Orders on time</dt>
            <dd>
              <span className="flex items-baseline gap-1.5">
                <span className="text-xl font-semibold tabular-nums leading-7 text-slate-900">{formatRounded(now.onTime)}</span>
                <span className="text-sm text-slate-700">of {formatRounded(now.orders)}</span>
                {then && <Delta figure="onTime" before={then} after={now} className="ml-auto" />}
              </span>
              <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-ube-100" aria-hidden="true">
                <span className="block h-full rounded-full bg-ube-600 transition-[width] duration-300" style={{ width: `${(now.orders ? now.onTime / now.orders : 1) * 100}%` }} />
              </span>
            </dd>
          </div>
          {FIGURES.filter((f) => LABELS[f.key] && f.key in now && now[f.key] !== null).map((f) => ({ f, more: behind(f.key) })).map(({ f, more: detail }) => (
            <div key={f.key} title={f.hint}>
              <dt className="whitespace-nowrap text-[13px] leading-4 text-slate-700">{LABELS[f.key]}</dt>
              <dd className="leading-7">
                {detail ? (
                  <button type="button" aria-expanded={open?.what === detail.what} title={detail.hint} onClick={(event) => setOpen(open?.what === detail.what ? null : { what: detail.what, anchor: anchorOf(event.currentTarget) })}
                    className="-mx-1.5 inline-flex items-center gap-1 rounded-md px-1.5 text-lg font-semibold tabular-nums leading-7 text-slate-900 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ube-600">
                    {f.format(now[f.key]!)}<ChevronDown className="h-4 w-4 text-slate-600" aria-hidden="true" />
                  </button>
                ) : <span className="text-lg font-semibold tabular-nums leading-7 text-slate-900">{f.format(now[f.key]!)}</span>}
              </dd>
              <dd className="h-4 leading-4">{then && (compareFigure(f, then, now)?.verdict !== 'same' ? <Delta figure={f.key} before={then} after={now} /> : f.key === 'margin' && <SmallMargin before={then} after={now} />)}</dd>
            </div>
          ))}
        </dl>
        {children}
      </div>

      {error && <p role="alert" className="border-t border-rose-100 bg-rose-50 px-5 py-2 text-[13px] text-rose-800">The change could not be checked: {error}</p>}

      {/* always as high: what is under it does not move when the first change is made */}
      <div className={`grid min-h-[94px] gap-px overflow-hidden rounded-b-xl border-t border-slate-200 bg-slate-200 ${words || broken.length ? 'grid-cols-1 lg:grid-cols-[1fr_1.25fr_1.1fr]' : 'grid-cols-2 lg:grid-cols-4'}`} role="status" aria-label={words ? 'What the changes did' : 'Today'}>
        {words || broken.length ? (
          <>
            <Column title={words ? 'What changed' : 'Nothing changed here yet'} lines={planLines} more={allOf(words?.plan.length ?? 0, words?.plan.length ?? 0)} onMore={more} />
            <Column title={words ? orderTitle(words) : 'Orders'} tone={words?.lost || words?.worse.length ? 'text-rose-800' : words?.better.length ? 'text-emerald-800' : undefined} lines={news.map(orderLine)} more={allOf(news.length, orders.length)} onMore={more} />
            <Column
              title={broken.length ? <><AlertTriangle className="h-4 w-4" aria-hidden="true" />{plural(broken.length, 'plant rule')} broken</> : <><Check className="h-4 w-4 text-emerald-700" aria-hidden="true" />All plant rules are kept</>}
              tone={broken.length ? 'text-rose-800' : undefined}
              action={broken.length > 0 && (
                <button type="button" className="btn btn-primary btn-sm -my-2 ml-auto" aria-expanded={open?.what === 'fix'} onClick={(event) => setOpen(open?.what === 'fix' ? null : { what: 'fix', anchor: anchorOf(event.currentTarget) })}>
                  <Wrench className="h-3.5 w-3.5" aria-hidden="true" />Fix it
                </button>
              )}
              {...ruleColumn(broken)} onMore={more}
            />
          </>
        ) : <Today session={session} pick={pick} />}
      </div>

      {open?.what === 'late' && (
        <Layer anchor={open.anchor} name="late" label="Late orders by product" width={600} onClose={close} head={<h2 className="text-base font-semibold text-slate-900">Late orders, {formatRounded(now.lateTons)} t</h2>}>
          <table className="data-table text-[13px]">
            <thead><tr><th>Product</th><th className="num">Late orders</th><th className="num">Late tons</th><th>Orders wait</th></tr></thead>
            <tbody>
              {worst.map(({ view, span }) => (
                <tr key={view.group} className="cursor-pointer hover:bg-slate-50" onClick={() => { pick.selectGroup(view.group); close(); }}>
                  <td><button type="button" className="inline-flex items-center gap-2 font-medium text-slate-900"><span className="h-3 w-3 rounded-[3px]" style={{ background: gradeColor(view.group) }} aria-hidden="true" />{dispOf(view.group, grades)}</button></td>
                  <td className="num">{view.orders.length - view.onTime} of {view.orders.length}</td>
                  <td className="num font-semibold text-slate-900">{formatRounded(view.lateTons)} t</td>
                  <td className="whitespace-nowrap">{dates(result, span.from, span.to)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-slate-700">Click a product to see its runs, its stock and its orders.</p>
        </Layer>
      )}
      {open?.what === 'output' && (
        <Layer anchor={open.anchor} name="output" label="Output by product" width={620} onClose={close} head={<h2 className="text-base font-semibold text-slate-900">What the plan makes{then ? ', and what your changes did to it' : ''}</h2>}>
          <OutputTable result={result} before={base} economics={economics} grades={grades} />
        </Layer>
      )}
      {open?.what === 'fix' && broken.length > 0 && <FixIt session={session} pick={pick} planner={planner} broken={broken} fixes={fixes} anchor={open.anchor} onClose={close} />}
      {open?.what === 'changes' && (words || broken.length > 0) && (
        <Layer anchor={open.anchor} name="changes" label="Everything that changed" width={620} onClose={close} head={<h2 className="text-base font-semibold text-slate-900">Everything that changed</h2>}>
          <div className="space-y-4 text-[13px] leading-5 text-slate-700">
            {broken.length > 0 && (
              <div>
                <h3 className="font-semibold text-rose-800">{plural(broken.length, 'plant rule')} broken</h3>
                <ul className="mt-1 list-disc space-y-1 pl-5">{broken.map((rule) => <li key={rule.text}><span className="font-medium text-slate-900">{rule.text}</span>{rule.hints.map((hint) => <span key={hint} className="block text-slate-700">{hint}</span>)}</li>)}</ul>
              </div>
            )}
            {words && <div><h3 className="font-semibold text-slate-900">In the plan</h3><ul className="mt-1 list-disc space-y-1 pl-5">{planLines.map((line, i) => <li key={i}>{line}</li>)}</ul></div>}
            {words && <div><h3 className="font-semibold text-slate-900">{orderTitle(words)}</h3><ul className="mt-1 list-disc space-y-1 pl-5">{orders.map((o) => <li key={o.key}><span className="font-medium text-slate-900">{o.what}</span>: {o.now}, was {o.was} <span className="whitespace-nowrap text-slate-600">(order {o.key})</span></li>)}</ul></div>}
          </div>
        </Layer>
      )}
    </section>
  );
}
