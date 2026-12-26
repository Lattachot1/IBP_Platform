import type { ReactNode } from 'react';
import { CalendarDays, Lock, Minus, Plus, Trash2, X } from 'lucide-react';

import { HoverCard } from '@/components/ui/HoverCard';
import { formatRounded, formatShortDay, plural, signed } from '@/lib/format';

import { reactorDays } from '../../designs/board';
import { beforeOf } from '../../designs/parts';
import { productView, shortestRun, type ProductView } from '../../designs/productView';
import { campaignTons } from '../../gantt/timeline';
import { dispOf, gradeColor } from '../../grades';
import { CLEAN_DAYS, PAIRS, campaignStarts, removeCampaign } from '../../manualPlan';
import type { PlanSession } from '../../PlanSession';
import { lengthChoice, mostDays, productChoice, withDays } from '../edits';
import { waitingSpan } from '../facts';
import type { Pick } from '../pick';
import { useChoices, useFirstDay } from '../useChoices';
import { cleaningOnShow, type DayChoice } from '../useDayChoice';
import { dates } from '../words';
import { ChoiceColumns, ChoiceTip, DayGrid, DayWords, H3, ProductChoices, usePanelTip } from './choices';

/** Lengths shown on each side of the present one. */
const REACH = 3;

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
function ItsRuns({ session, pick, choice }: { session: PlanSession; pick: Pick; choice: DayChoice }) {
  const { draft, result } = session.plan!;
  const starts = campaignStarts(draft);
  const firstDay = useFirstDay(session);
  // a run that is over is only named when it is on show
  const mine = draft.campaigns.map((c, i) => ({ ...c, i })).filter((c) => c.grade === pick.group && (starts[c.i] + c.days >= firstDay || c.i === pick.campaign));
  const adding = choice.open && choice.what === 'add';
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Runs of ${dispOf(pick.group, session.grades)}`}>
      {mine.map(({ i, days }) => (
        <button key={i} type="button" aria-pressed={pick.campaign === i && !adding} onClick={() => { choice.cancel(); pick.selectRun(i); }}
          className={`rounded-md border px-2 py-1 text-xs tabular-nums focus-visible:outline focus-visible:outline-2 focus-visible:outline-ube-600 ${pick.campaign === i && !adding ? 'border-slate-900 bg-slate-900 font-medium text-white' : 'border-slate-300 text-slate-800 hover:border-slate-500'}`}>
          {dates(result, starts[i], starts[i] + days - 1)}
        </button>
      ))}
      <button type="button" aria-pressed={adding} onClick={() => (adding ? choice.cancel() : choice.start('add'))} className={`inline-flex items-center gap-1 rounded-md border border-dashed px-2 py-1 text-xs font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-ube-600 ${adding ? 'border-ube-600 bg-ube-100 text-ube-700' : 'border-slate-400 text-slate-800 hover:border-slate-600'}`}>
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />Add a run
      </button>
    </div>
  );
}

/** Choosing a day: in the small calendar here, or on the page itself. */
function ChooseDay({ session, choice, grid, day, onDay }: {
  session: PlanSession; choice: DayChoice;
  /** false: the days are chosen on the page */
  grid: boolean;
  /** the day under the pointer */
  day: number | null;
  onDay: (day: number | null) => void;
}) {
  return (
    <div className="rounded-lg border border-ube-600 p-3">
      <div className="mb-2 flex items-start justify-between gap-2">
        <H3 note="Pick its first day. The numbers are orders on time, more or fewer than now.">{choice.title}</H3>
        <button type="button" className="icon-btn -mr-1 -mt-1 h-7 w-7 border-transparent" aria-label="Cancel" title="Cancel" onClick={choice.cancel}><X className="h-4 w-4" /></button>
      </div>
      {grid && <DayGrid session={session} choice={choice} onDay={onDay} />}
      {/* always as high, whatever a day has to say */}
      <div className={`min-h-[124px] ${grid ? 'mt-2.5' : ''}`}><DayWords session={session} choice={choice} day={day} hint={grid ? '' : 'Click a day in the calendar.'} /></div>
    </div>
  );
}

/** Length, place and product of the run on show. Every choice says beforehand what it does, and leads to a plan that keeps the plant rules. */
function RunControls({ session, pick, choice }: { session: PlanSession; pick: Pick; choice: DayChoice }) {
  const { grades, rules } = session;
  const { draft, result } = session.plan!;
  const index = pick.campaign!;
  const run = draft.campaigns[index];
  const name = dispOf(run.grade, grades);
  const start = campaignStarts(draft)[index];
  const last = index === draft.campaigns.length - 1;
  const firstDay = useFirstDay(session);
  const { hover, show, hide } = usePanelTip();
  const over = start + run.days < firstDay;
  const begun = start < firstDay;
  const most = mostDays(draft, index, rules);
  const least = begun ? firstDay - start : 1;
  const lengths = over ? [] : Array.from({ length: REACH * 2 + 1 }, (_, i) => run.days - REACH + i).filter((d) => d >= least && d <= most);
  // the nearest lengths are asked for first; the letter keeps them in this order
  const asked = lengths.filter((d) => d !== run.days).sort((a, b) => Math.abs(a - run.days) - Math.abs(b - run.days));
  const outcomes = useChoices(session, Object.fromEntries(asked.map((d) => [`d${d}`, lengthChoice(draft, index, d, rules)])));

  function resize(days: number) {
    const outcome = outcomes[`d${days}`];
    const day = last ? start + run.days - 1 : start;
    hide();
    if (outcome?.plan) pick.take(outcome.plan, run.grade, day);
    // not worked out yet: just do it, the page says what it breaks
    else if (!outcome) pick.change(withDays(draft, index, days, rules), day);
    else pick.say({ text: `${name} cannot run ${plural(days, 'day')} here: no plan with it keeps the plant rules.` });
  }
  const step = (by: number, label: string, icon: ReactNode) => {
    const days = run.days + by;
    const possible = days >= least && days <= most;
    return (
      <button type="button" className="icon-btn h-11 w-11 rounded-full" disabled={!possible} aria-label={label} onClick={() => resize(days)}
        onPointerMove={(event) => { if (possible) show(event, <ChoiceTip session={session} title={plural(days, 'day')} outcome={outcomes[`d${days}`]} />); }} onPointerLeave={hide}>{icon}</button>
    );
  };
  return (
    <>
      <div>
        <div className="flex items-center justify-between gap-3">
          {step(-1, 'One day shorter', <Minus className="h-5 w-5" />)}
          <div className="text-center">
            <div className="text-2xl font-semibold tabular-nums leading-8 text-slate-900">{plural(run.days, 'day')}</div>
            <div className="text-[13px] text-slate-600">{dates(result, start, start + run.days - 1)}, {formatRounded(campaignTons(draft, result)[index])} t</div>
          </div>
          {step(1, 'One day longer', <Plus className="h-5 w-5" />)}
        </div>
        {run.days < shortestRun(rules, run.grade) && !last && <p className="mt-1 text-center text-xs font-medium text-rose-700">The shortest run of {name} is {shortestRun(rules, run.grade)} days</p>}
        {over ? <p className="mt-3 text-center text-[13px] text-slate-600">This run is over.</p> : (
          <div className="mt-3 flex justify-center gap-1.5">
            <button type="button" className="btn btn-sm" disabled={begun} title={begun ? 'It has started: only its end can change' : undefined} onClick={() => choice.start('move')}><CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />Move to another day</button>
            <button type="button" className="btn btn-sm" disabled={begun || draft.campaigns.length < 2} onClick={() => pick.change(removeCampaign(draft, index), Math.max(0, start - 1), false)}><Trash2 className="h-3.5 w-3.5" aria-hidden="true" />Remove</button>
          </div>
        )}
      </div>
      {!over && (
        <>
          <div>
            <H3 note="Orders on time, more or fewer than now">Another length</H3>
            <ChoiceColumns session={session} onHover={show} onLeave={hide} items={lengths.map((d) => ({
              key: String(d), label: `${d} d`, name: plural(d, 'day'), outcome: outcomes[`d${d}`], now: d === run.days, onPick: () => resize(d),
            }))} />
          </div>
          {start + run.days > firstDay && (
            <ProductChoices
              session={session} pick={pick} first={Math.max(start, firstDay)} onHover={show} onLeave={hide}
              title={begun ? `Another product from ${formatShortDay(result.days[firstDay].iso)} on` : 'Another product on these days'}
              options={Object.fromEntries(grades.filter((g) => g.id !== run.grade).map((g) => [g.id, productChoice(draft, index, g.id, firstDay)]))}
            />
          )}
        </>
      )}
      <HoverCard above hover={hover} />
    </>
  );
}

const Row = ({ name, children }: { name: string; children: ReactNode }) => (
  <div className="flex items-baseline justify-between gap-4 border-b border-slate-100 py-1.5 last:border-0">
    <dt className="text-slate-600">{name}</dt><dd className="text-right font-medium tabular-nums text-slate-900">{children}</dd>
  </div>
);

/** A cleaning: how long the reactors worked before it, and another first day for it. */
function Cleaning({ session, pick, choice, grid, day, onDay }: { session: PlanSession; pick: Pick; choice: DayChoice; grid: boolean; day: number | null; onDay: (day: number | null) => void }) {
  const { plan, rules, origin, grades } = session;
  const { draft, result } = plan!;
  const { pair } = pick.cleaning!;
  const shown = cleaningOnShow(session, pick);
  if (!shown) return <p className="p-5 text-sm text-slate-600">{pair} is not cleaned in this plan any more.</p>;
  const { cleaning, vcr } = shown;
  const days = reactorDays(result, pair, (pair === 'RX1-2' ? origin?.request.initial.rx12_age : origin?.request.initial.rx34_age) ?? 0, rules?.cleaning_days ?? CLEAN_DAYS);
  const again = days.findIndex((d, i) => i > cleaning.to && d.status === 'prod');
  const run = vcr === null ? '' : dispOf(draft.campaigns[vcr].grade, grades);
  return (
    <>
      <header className="border-b border-slate-200 bg-slate-100 px-5 py-3.5" style={{ boxShadow: 'inset 5px 0 0 #64748b' }}>
        <h2 className="flex items-center gap-2 text-lg font-semibold leading-6 text-slate-900">Cleaning of {pair}</h2>
        <p className="text-[13px] leading-5 text-slate-800">{dates(result, cleaning.from, cleaning.to)}, {plural(cleaning.to - cleaning.from + 1, 'day')}</p>
      </header>
      <div className="space-y-4 p-5">
        <dl className="text-[13px]">
          <Row name="Days of work before it">{cleaning.after}{rules ? ` of at most ${rules.max_age_days}` : ''}</Row>
          <Row name="Works again">{again < 0 ? 'after this plan' : `from ${formatShortDay(result.days[again].iso)}`}</Row>
          <Row name="Meanwhile">{PAIRS.find((p) => p !== pair)} works</Row>
        </dl>
        {vcr !== null && <p className="flex gap-2 text-[13px] leading-5 text-slate-700"><Lock className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" /><span>It starts as soon as the VCR products end. On another day, {run} gets longer or shorter with it.</span></p>}
        {choice.dropped !== null ? <p className="text-[13px] leading-5 text-slate-700" role="status">Looking for the nearest possible day</p>
          : choice.open ? <ChooseDay session={session} choice={choice} grid={grid} day={day} onDay={onDay} />
            : choice.days.length ? <button type="button" className="btn w-full" onClick={() => choice.start('clean')}><CalendarDays className="h-4 w-4" aria-hidden="true" />Move to another day</button>
              : <p className="text-[13px] text-slate-600">It has started already and cannot be moved.</p>}
      </div>
    </>
  );
}

/** Everything about what was clicked, and every way to change it. */
export function SidePanel({ session, pick, choice, grid = true, day, onDay, extra }: {
  session: PlanSession;
  pick: Pick;
  choice: DayChoice;
  /** a day is chosen in a small calendar in the panel; false: on the page */
  grid?: boolean;
  /** the day that is looked at while a day is chosen */
  day: number | null;
  onDay: (day: number | null) => void;
  /** between the runs and the controls */
  extra?: ReactNode;
}) {
  const { result } = session.plan!;
  const base = beforeOf(session);
  if (pick.cleaning) return <Cleaning key={`${pick.cleaning.pair}${pick.cleaning.nth}`} session={session} pick={pick} choice={choice} grid={grid} day={day} onDay={onDay} />;
  return (
    <>
      <ProductHead session={session} view={productView(result, pick.group)} before={base && productView(base, pick.group)} />
      <div className="space-y-4 p-5">
        <ItsRuns session={session} pick={pick} choice={choice} />
        {choice.open && <ChooseDay session={session} choice={choice} grid={grid} day={day} onDay={onDay} />}
        {extra}
        {!choice.open && (pick.campaign !== null
          ? <RunControls key={pick.campaign} session={session} pick={pick} choice={choice} />
          : <p className="text-[13px] leading-5 text-slate-600">The plan makes no {dispOf(pick.group, session.grades)}.</p>)}
      </div>
    </>
  );
}
