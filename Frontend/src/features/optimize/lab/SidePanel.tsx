import { useState, type ReactNode } from 'react';
import { AlertTriangle, ArrowLeft, ArrowRight, Lock, Minus, Plus, Trash2 } from 'lucide-react';

import { Segmented } from '@/components/ui/Segmented';
import { isLate, orderKey, orderMoves } from '@/features/plans/figures';
import { todayIso } from '@/lib/dates';
import { formatRounded, formatShortDay, plural, signed } from '@/lib/format';

import { reactorDays } from '../designs/board';
import { EffectColumns, beforeOf, effectWords } from '../designs/parts';
import { lengthLimits, productView, shortestRun, type ProductView } from '../designs/productView';
import { useOptionEffects, type Effect } from '../designs/useOptionEffects';
import { campaignTons } from '../gantt/timeline';
import { dispOf, gradeColor } from '../grades';
import { CLEAN_DAYS, PAIRS, campaignAt, campaignStarts, horizonOf, moveCampaign, moveCleaning, removeCampaign, setCampaignGrade } from '../manualPlan';
import type { PlanSession } from '../PlanSession';
import { cleaningsOf, dayOfPlan, isFixed, waitingSpan } from './facts';
import { withLength, type Pick } from './pick';
import { dates, lateness } from './words';

const H3 = ({ children, note }: { children: ReactNode; note?: string }) => (
  <h3 className="text-[13px] font-semibold leading-5 text-slate-900">{children}{note && <span className="block text-xs font-normal leading-4 text-slate-600">{note}</span>}</h3>
);

/** Orders on time, more or fewer than now, in words. */
function EffectText({ effect }: { effect: Effect | undefined }) {
  if (!effect) return <span className="inline-block h-3 w-9 animate-pulse rounded bg-slate-200 motion-reduce:animate-none" aria-hidden="true" />;
  const { onTime, breaks } = effect;
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium tabular-nums ${onTime > 0 ? 'text-emerald-700' : onTime < 0 ? 'text-rose-700' : 'text-slate-600'}`}>
      {breaks && <AlertTriangle className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />}
      {onTime === 0 ? 'same' : `${Math.abs(onTime)} ${onTime > 0 ? 'more' : 'fewer'}`}
    </span>
  );
}

/** Another product for the run: what the plant allows here first, the rest small below it. */
function OtherProduct({ session, pick }: { session: PlanSession; pick: Pick }) {
  const { grades, rules, plan } = session;
  const { draft } = plan!;
  const index = pick.campaign!;
  const own = draft.campaigns[index].grade;
  const [before, after] = [draft.campaigns[index - 1]?.grade, draft.campaigns[index + 1]?.grade];
  const may = (a: string | undefined, b: string | undefined) => !a || !b || a === b || !rules || rules.transitions.some(([x, y]) => x === a && y === b);
  const options = grades.filter((g) => g.id !== own).map((g) => ({ ...g, fits: may(before, g.id) && may(g.id, after), draft: setCampaignGrade(draft, index, g.id) }));
  const effects = useOptionEffects(session, options.map((o) => ({ key: o.id, draft: o.draft })));
  const start = campaignStarts(draft)[index];
  const button = (o: (typeof options)[number]) => (
    <button key={o.id} type="button" title={effectWords(effects[o.id])} aria-label={`${o.disp}: ${effectWords(effects[o.id])}`} onClick={() => pick.change(o.draft, start)}
      className={`flex items-center gap-2 rounded-lg border text-left transition-colors hover:border-slate-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ube-600 ${o.fits ? 'border-slate-300 px-2.5 py-1.5 text-[13px] font-medium text-slate-900' : 'border-slate-200 px-2 py-1 text-xs text-slate-600'}`}>
      <span className={`w-1.5 shrink-0 self-stretch rounded-full ${o.fits ? '' : 'my-0.5'}`} style={{ background: gradeColor(o.id) }} aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block truncate">{o.disp}</span>
        {o.fits && <EffectText effect={effects[o.id]} />}
      </span>
    </button>
  );
  const [fits, others] = [options.filter((o) => o.fits), options.filter((o) => !o.fits)];
  const name = (grade: string | undefined) => dispOf(grade ?? '', grades);
  const place = before && after ? `between ${name(before)} and ${name(after)}` : before ? `after ${name(before)}` : `before ${name(after)}`;
  return (
    <div>
      <H3 note={fits.length ? 'Orders on time, more or fewer than now' : undefined}>Make another product on these days</H3>
      {fits.length > 0 && <div className="mt-2 grid grid-cols-2 gap-1.5">{fits.map(button)}</div>}
      {others.length > 0 && <p className={`mb-1.5 text-xs text-slate-600 ${fits.length ? 'mt-3' : ''}`}>{fits.length ? 'Not allowed' : 'The plant allows no other product'} {place}{fits.length ? '' : '. Not allowed:'}</p>}
      <div className="grid grid-cols-3 gap-1.5">{others.map(button)}</div>
    </div>
  );
}

/** Orders on time with a shorter or a longer run. */
function OtherLength({ session, pick }: { session: PlanSession; pick: Pick }) {
  const { draft } = session.plan!;
  const index = pick.campaign!;
  const { days } = draft.campaigns[index];
  const start = campaignStarts(draft)[index];
  const last = index === draft.campaigns.length - 1;
  const most = pick.shift && !last ? horizonOf(draft) - start - 1 : lengthLimits(draft, index).to;
  const lengths = Array.from({ length: 7 }, (_, i) => days - 3 + i).filter((d) => d >= 1 && d <= most);
  const make = (d: number) => withLength(draft, index, d, pick.shift);
  const effects = useOptionEffects(session, lengths.filter((d) => d !== days).map((d) => ({ key: String(d), draft: make(d) })));
  return (
    <div>
      <H3>Orders on time with another length</H3>
      <EffectColumns
        height={104}
        items={lengths.map((d) => ({
          key: String(d), label: `${d} d`, name: plural(d, 'day'), effect: effects[d], now: d === days,
          onPick: () => pick.change(make(d), last ? start + days - 1 : start),
        }))}
      />
      {lengths.some((d) => effects[d]?.breaks) && <p className="mt-1 text-xs text-slate-600"><AlertTriangle className="mr-1 inline h-3.5 w-3.5 text-amber-600" aria-hidden="true" />breaks a plant rule</p>}
    </div>
  );
}

/** Name of the product with what its orders do, on a tint of its own color. */
function ProductHead({ session, view, before }: { session: PlanSession; view: ProductView; before: ProductView | null }) {
  const { result } = session.plan!;
  const span = waitingSpan(view);
  const by = before ? Math.round(view.lateTons - before.lateTons) : 0;
  return (
    <header className="border-b border-slate-200 px-5 py-3.5" style={{ background: `color-mix(in srgb, ${gradeColor(view.group)} 16%, white)`, boxShadow: `inset 5px 0 0 ${gradeColor(view.group)}` }}>
      <h2 className="text-lg font-semibold leading-6 text-slate-900">{dispOf(view.group, session.grades)}</h2>
      <p className="text-[13px] leading-5 text-slate-800">
        {view.orders.length === 0 ? 'No orders in this plan' : view.lateTons < 0.5 ? `All ${plural(view.orders.length, 'order')} on time` : (
          <><span className="font-semibold">{formatRounded(view.lateTons)} t late</span>{by !== 0 && <span className={by > 0 ? 'text-rose-700' : 'text-emerald-800'}> ({signed(by)} t)</span>}, {view.orders.length - view.onTime} of {plural(view.orders.length, 'order')}{span && <><br />They wait {dates(result, span.from, span.to)}</>}</>
        )}
      </p>
    </header>
  );
}

/** The runs of the product as buttons, and one more to add a run. */
function ItsRuns({ session, pick, adding, onAdd }: { session: PlanSession; pick: Pick; adding: boolean; onAdd: () => void }) {
  const { draft, result } = session.plan!;
  const starts = campaignStarts(draft);
  const mine = draft.campaigns.map((c, i) => ({ ...c, i })).filter((c) => c.grade === pick.group);
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Runs of ${dispOf(pick.group, session.grades)}`}>
      {mine.map(({ i, days }) => (
        <button key={i} type="button" aria-pressed={pick.campaign === i} onClick={() => pick.selectRun(i)}
          className={`rounded-md border px-2 py-1 text-xs tabular-nums focus-visible:outline focus-visible:outline-2 focus-visible:outline-ube-600 ${pick.campaign === i ? 'border-slate-900 bg-slate-900 font-medium text-white' : 'border-slate-300 text-slate-800 hover:border-slate-500'}`}>
          {dates(result, starts[i], starts[i] + days - 1)}
        </button>
      ))}
      <button type="button" aria-pressed={adding} onClick={onAdd} className={`inline-flex items-center gap-1 rounded-md border border-dashed px-2 py-1 text-xs font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-ube-600 ${adding ? 'border-ube-600 bg-ube-100 text-ube-700' : 'border-slate-400 text-slate-800 hover:border-slate-600'}`}>
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />Add a run
      </button>
    </div>
  );
}

function RunControls({ session, pick }: { session: PlanSession; pick: Pick }) {
  const { draft, result } = session.plan!;
  const index = pick.campaign!;
  const run = draft.campaigns[index];
  const next = draft.campaigns[index + 1];
  const start = campaignStarts(draft)[index];
  const last = !next;
  const most = pick.shift && next ? horizonOf(draft) - start - 1 : lengthLimits(draft, index).to;
  const resize = (days: number) => pick.change(withLength(draft, index, days, pick.shift), last ? start + run.days - 1 : start);
  const move = (by: number) => {
    const moved = moveCampaign(draft, index, index + by);
    pick.change(moved, campaignStarts(moved)[index + by]);
  };
  const shortest = shortestRun(session.rules, run.grade);
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <button type="button" className="icon-btn h-11 w-11 rounded-full" disabled={run.days <= 1} aria-label="One day shorter" title="One day shorter" onClick={() => resize(run.days - 1)}><Minus className="h-5 w-5" /></button>
        <div className="text-center">
          <div className="text-2xl font-semibold tabular-nums leading-8 text-slate-900">{plural(run.days, 'day')}</div>
          <div className="text-[13px] text-slate-600">{dates(result, start, start + run.days - 1)}, {formatRounded(campaignTons(draft, result)[index])} t</div>
        </div>
        <button type="button" className="icon-btn h-11 w-11 rounded-full" disabled={run.days >= most} aria-label="One day longer" title="One day longer" onClick={() => resize(run.days + 1)}><Plus className="h-5 w-5" /></button>
      </div>
      {run.days >= most && next && !pick.shift && <p className="mt-1 text-center text-xs font-medium text-slate-800">{dispOf(next.grade, session.grades)} has no more days to give</p>}
      {run.days < shortest && !last && <p className="mt-1 text-center text-xs font-medium text-rose-700">The shortest run of {dispOf(run.grade, session.grades)} is {shortest} days</p>}
      {next && (
        <div className="mt-3 [&_.inline-flex]:grid [&_.inline-flex]:grid-cols-2 [&_label]:px-1 [&_label]:text-center [&_label]:text-xs">
          <Segmented<'next' | 'all'> label="When it gets longer or shorter" showLabel value={pick.shift ? 'all' : 'next'} onChange={(id) => pick.setShift(id === 'all')}
            options={[
              { id: 'next', label: `${dispOf(next.grade, session.grades)} gives the days`, hint: 'The next run gets shorter or longer; all other runs stay on their days' },
              { id: 'all', label: 'Later runs move', hint: 'All later runs start later or earlier; the last one of the plan gets shorter or longer' },
            ]} />
        </div>
      )}
      <div className="mt-3 grid grid-cols-3 gap-1.5">
        <button type="button" className="btn btn-sm gap-1 px-1.5" disabled={index === 0} title={index > 0 ? `Change places with ${dispOf(draft.campaigns[index - 1].grade, session.grades)}` : undefined} onClick={() => move(-1)}><ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />Earlier</button>
        <button type="button" className="btn btn-sm gap-1 px-1.5" disabled={last} title={next && `Change places with ${dispOf(next.grade, session.grades)}`} onClick={() => move(1)}>Later<ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /></button>
        <button type="button" className="btn btn-sm gap-1 px-1.5" disabled={draft.campaigns.length < 2} onClick={() => pick.change(removeCampaign(draft, index), Math.max(0, start - 1))}><Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />Remove</button>
      </div>
    </div>
  );
}

const Row = ({ name, children }: { name: string; children: ReactNode }) => (
  <div className="flex items-baseline justify-between gap-4 border-b border-slate-100 py-1.5 last:border-0">
    <dt className="text-slate-600">{name}</dt><dd className="text-right font-medium tabular-nums text-slate-900">{children}</dd>
  </div>
);

/** A cleaning: how long the reactors worked before it, moving it, or why it cannot move and what moves it. */
function Cleaning({ session, pick }: { session: PlanSession; pick: Pick }) {
  const { plan, editor, rules, origin, grades } = session;
  const { draft, result } = plan!;
  const [asked, setAsked] = useState<{ from: number; to: number } | null>(null);
  const { pair, nth } = pick.cleaning!;
  const mine = cleaningsOf({ result, origin, rules }).filter((c) => c.pair === pair);
  const cleaning = mine[Math.min(nth, mine.length - 1)];
  const fixed = !!cleaning && isFixed(cleaning, result, rules);
  // the run that ends where a fixed cleaning begins
  const vcr = cleaning && fixed ? campaignAt(draft, cleaning.from - 1) : -1;
  const run = draft.campaigns[vcr];
  const after = draft.campaigns[vcr + 1];
  const options = run ? [-1, 1, 2, 3].filter((by) => run.days + by >= 1).map((by) => {
    // more days than the next run can give: then the later runs move along
    const shift = pick.shift || (!!after && by >= after.days);
    return { key: String(by), by, shift, draft: withLength(draft, vcr, run.days + by, shift) };
  }) : [];
  const effects = useOptionEffects(session, options);
  if (!cleaning) return <p className="p-5 text-sm text-slate-600">{pair} is not cleaned in this plan any more.</p>;
  const limit = rules?.max_age_days;
  const days = reactorDays(result, pair, (pair === 'RX1-2' ? origin?.request.initial.rx12_age : origin?.request.initial.rx34_age) ?? 0, rules?.cleaning_days ?? CLEAN_DAYS);
  const again = days.findIndex((d, i) => i > cleaning.to && d.status === 'prod');
  const day = (i: number) => formatShortDay(result.days[Math.max(0, Math.min(i, result.days.length - 1))].iso);
  const index = draft.cleanings.findIndex((c) => c.pair === pair && c.start === cleaning.from);
  const move = (by: number) => {
    setAsked({ from: cleaning.from, to: cleaning.from + by });
    editor.commit(moveCleaning(draft, index, cleaning.from + by, result.days.length));
  };
  const elsewhere = asked && !plan!.checking && cleaning.from !== asked.to;
  return (
    <>
      <header className="border-b border-slate-200 bg-slate-100 px-5 py-3.5" style={{ boxShadow: 'inset 5px 0 0 #64748b' }}>
        <h2 className="flex items-center gap-2 text-lg font-semibold leading-6 text-slate-900">Cleaning of {pair}{fixed && <Lock className="h-4 w-4 text-slate-600" aria-label="Fixed days" />}</h2>
        <p className="text-[13px] leading-5 text-slate-800">{dates(result, cleaning.from, cleaning.to)}, {plural(cleaning.to - cleaning.from + 1, 'day')}</p>
      </header>
      <div className="space-y-4 p-5">
        <dl className="text-[13px]">
          <Row name="Days of work before it">{cleaning.after}{limit ? ` of at most ${limit}` : ''}</Row>
          <Row name="Works again">{again < 0 ? 'after this plan' : `from ${day(again)}`}</Row>
          <Row name="Meanwhile">{PAIRS.find((p) => p !== pair)} works</Row>
        </dl>
        {fixed && run ? (
          <div>
            <H3>It cannot be moved by itself</H3>
            <p className="mt-0.5 text-[13px] leading-5 text-slate-700">Plant rule: {pair} is cleaned as soon as the VCR products end, and {dispOf(run.grade, grades)} ends on {day(cleaning.from - 1)}. Let {dispOf(run.grade, grades)} end on another day, and the cleaning moves with it:</p>
            <div className="mt-2 space-y-1.5">
              {options.map((o) => (
                <button key={o.key} type="button" onClick={() => { pick.change(o.draft, cleaning.from - 1); pick.selectCleaning(pair, nth); }}
                  className="flex w-full items-center justify-between gap-3 rounded-lg border border-slate-300 px-3 py-2 text-left text-[13px] hover:border-slate-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ube-600" title={effectWords(effects[o.key])}>
                  <span><span className="block font-medium text-slate-900">Cleaning from {day(cleaning.from + o.by)}</span><span className="text-xs text-slate-600">{dispOf(run.grade, grades)} {plural(Math.abs(o.by), 'day')} {o.by > 0 ? 'longer' : 'shorter'}{o.shift ? ', later runs move' : ''}</span></span>
                  <span className="text-right"><EffectText effect={effects[o.key]} /><span className="block text-[11px] text-slate-500">orders on time</span></span>
                </button>
              ))}
            </div>
            {options.some((o) => effects[o.key]?.breaks) && <p className="mt-2 text-xs text-slate-600"><AlertTriangle className="mr-1 inline h-3.5 w-3.5 text-amber-600" aria-hidden="true" />breaks a plant rule</p>}
          </div>
        ) : (
          <div>
            <H3>Move it</H3>
            <div className="mt-2 grid grid-cols-4 gap-1.5" role="group" aria-label="Move the cleaning">
              {[-7, -1, 1, 7].map((by) => (
                <button key={by} type="button" className="btn btn-sm px-1" disabled={plan!.checking || index < 0 || cleaning.from + by < 0 || cleaning.from + by >= result.days.length} onClick={() => move(by)} aria-label={`${plural(Math.abs(by), 'day')} ${by < 0 ? 'earlier' : 'later'}`}>
                  {by < 0 && <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />}{Math.abs(by)} d{by > 0 && <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
                </button>
              ))}
            </div>
            <p className={`mt-2 text-xs leading-5 ${elsewhere ? 'font-medium text-slate-900' : 'text-slate-600'}`} role="status">
              {elsewhere ? (cleaning.from === asked.from ? `The plant rules do not allow ${day(asked.to)}, so it stays.` : `The plant rules do not allow ${day(asked.to)}. It went to the nearest days they do.`) : 'It goes to the nearest days the plant rules allow.'}
            </p>
          </div>
        )}
      </div>
    </>
  );
}

/** Everything about what was clicked, and every way to change it. */
export function SidePanel({ session, pick, adding, onAdd, extra, children }: {
  session: PlanSession;
  pick: Pick;
  /** the days for a new run are being chosen on the plan */
  adding: boolean;
  onAdd: () => void;
  /** between the runs and the controls */
  extra?: ReactNode;
  /** under the controls */
  children?: ReactNode;
}) {
  const { result } = session.plan!;
  const base = beforeOf(session);
  if (pick.cleaning) return <Cleaning key={`${pick.cleaning.pair}${pick.cleaning.nth}`} session={session} pick={pick} />;
  return (
    <>
      <ProductHead session={session} view={productView(result, pick.group)} before={base && productView(base, pick.group)} />
      <div className="space-y-4 p-5">
        <ItsRuns session={session} pick={pick} adding={adding} onAdd={onAdd} />
        {extra}
        {pick.campaign !== null ? (
          <>
            <RunControls session={session} pick={pick} />
            <OtherLength session={session} pick={pick} />
            <OtherProduct session={session} pick={pick} />
          </>
        ) : <p className="text-[13px] leading-5 text-slate-600">The plan makes no {dispOf(pick.group, session.grades)}.</p>}
        {children}
      </div>
    </>
  );
}

/** The orders of a product that are late, or that the changes moved; all of them on a click. */
export function Orders({ session, group, most = 6, wide = false }: { session: PlanSession; group: string; most?: number; wide?: boolean }) {
  const { productNames, plan } = session;
  const [all, setAll] = useState(false);
  const base = beforeOf(session);
  const view = productView(plan!.result, group);
  const mine = new Set(view.orders.map(orderKey));
  const moves = base ? orderMoves(base, plan!.result).filter((m) => mine.has(orderKey(m.order))) : [];
  const moved = new Set(moves.map((m) => orderKey(m.order)));
  const late = view.orders.filter((o) => isLate(o) && !moved.has(orderKey(o))).sort((a, b) => a.due_date.localeCompare(b.due_date));
  const rows = [
    ...moves.map((m) => ({ order: m.order, was: m.before && lateness(m.before), tone: m.verdict === 'better' ? 'text-emerald-700' : 'text-rose-700' })),
    ...late.map((order) => ({ order, was: null, tone: 'text-rose-700' })),
  ];
  const name = dispOf(group, session.grades);
  return (
    <div>
      <h3 className="text-[13px] font-semibold text-slate-900">
        {moves.length ? `${plural(moves.length, 'order')} of ${name} changed by you${late.length ? `, ${late.length} more late` : ''}` : late.length ? `${plural(late.length, 'late order')} of ${name}` : `Every order of ${name} is on time`}
      </h3>
      <ul className={`mt-1 text-[13px] ${wide ? 'grid grid-cols-[repeat(auto-fill,minmax(min(100%,270px),1fr))] gap-x-8' : ''}`}>
        {(all ? rows : rows.slice(0, most)).map(({ order, was, tone }) => (
          <li key={orderKey(order)} className="flex items-baseline justify-between gap-3 border-b border-slate-100 py-1.5">
            <span className="min-w-0">
              <span className="block truncate text-slate-900">{productNames[order.material_no] ?? order.material_no}, {formatRounded(order.open_tons)} t</span>
              <span className="text-xs text-slate-600">loads {formatShortDay(order.due_date)}{order.ready_date && isLate(order) ? `, ready ${formatShortDay(order.ready_date)}` : ''}</span>
            </span>
            <span className="shrink-0 text-right">
              <span className={`font-medium ${tone}`}>{lateness(order)}</span>
              {was && <span className="block text-xs text-slate-500">was {was}</span>}
            </span>
          </li>
        ))}
      </ul>
      {rows.length > most && <button type="button" className="link mt-2 text-[13px]" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${rows.length}`}</button>}
    </div>
  );
}

/** Today as a day of the plan on screen. */
export const useToday = (session: PlanSession): number | null => (session.plan ? dayOfPlan(session.plan.result, todayIso()) : null);
