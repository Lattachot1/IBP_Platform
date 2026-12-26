import { useState } from 'react';
import { ArrowLeft, ArrowRight, Minus, Plus } from 'lucide-react';

import { DayPlayer } from '@/components/ui/DayPlayer';
import { daysBetween, todayIso } from '@/lib/dates';
import { formatRounded, formatShortDay, plural } from '@/lib/format';

import { dispOf, gradeColor, gradeInk } from '../grades';
import { CLEAN_DAYS, PAIRS, campaignAt, campaignStarts, moveCampaign, resizeCampaign } from '../manualPlan';
import type { PlanSession } from '../PlanSession';
import { reactorDays, type ReactorDay } from './board';
import { EffectNote, LengthChart, ProductChoice } from './parts';
import { ProductDetails } from './layers';
import { lengthLimits, paintDays, productView, setLength } from './productView';
import { runDates } from './RunPanel';
import type { Focus } from './useFocus';
import { usePreviewDrag } from './usePreviewDrag';

/** Two reactors side by side: what is in them, and how long since they were cleaned. */
function Pair({ name, day, limit, makes, onClick }: { name: string; day: ReactorDay; limit: number; makes: string | null; onClick?: () => void }) {
  const [first, second] = name === 'RX1-2' ? ['RX1', 'RX2'] : ['RX3', 'RX4'];
  const fill = day.grade ? gradeColor(day.grade) : day.status === 'clean' ? undefined : 'rgb(255 255 255 / 0.08)';
  const state = day.status === 'prod' ? `Makes ${makes}` : day.status === 'clean' ? 'Cleaning' : day.status === 'stop' ? 'Stopped' : 'Standby';
  return (
    <button type="button" onClick={onClick} className="block w-full rounded-xl p-2 text-left hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">
      <span className="flex gap-2">
        {[first, second].map((id) => (
          <span key={id} className="relative h-24 flex-1 overflow-hidden rounded-b-[26px] rounded-t-xl border-2 border-white/40" >
            <span className={`absolute inset-x-0 bottom-0 transition-all duration-300 ${day.status === 'clean' ? 'cleaning h-full opacity-60' : day.grade ? 'h-2/3' : 'h-1/6'}`} style={{ background: fill }} />
            <span className="absolute inset-x-0 top-1.5 text-center text-xs font-semibold text-white [text-shadow:0_1px_3px_#0a2036]">{id}</span>
          </span>
        ))}
      </span>
      <span className="mt-2 flex items-baseline justify-between text-[13px] text-white"><span className="font-semibold">{state}</span><span className="tabular-nums text-slate-300">{day.status === 'clean' ? `after ${day.from} days` : `${day.to} of ${limit} days used`}</span></span>
      <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-white/15"><span className="block h-full rounded-full bg-white transition-all duration-300" style={{ width: `${Math.min(100, ((day.status === 'clean' ? 0 : day.to) / limit) * 100)}%` }} /></span>
    </button>
  );
}

/** Design C: the plant on one day. Play the days and watch the tanks; change what is made from the day you stop at. */
export function PlantDesign({ session, focus }: { session: PlanSession; focus: Focus }) {
  const { plan, grades, rules, origin, editor } = session;
  const { result } = plan!;
  // the plant as it is today, when the plan is running
  const [day, setDay] = useState(() => {
    const today = daysBetween(result.start_date, todayIso());
    return today > 0 && today < result.days.length ? today : 0;
  });
  const { held, begin } = usePreviewDrag<'edge'>({ draft: plan!.draft, editor, onDrop: (done, i) => focus.show(i, done.campaigns[i].grade) });
  const draft = held?.draft ?? plan!.draft;
  const count = result.days.length;
  const starts = campaignStarts(draft);
  const limit = rules?.max_age_days ?? 60;
  const qcDays = rules?.qc_days ?? 5;
  const reactors = PAIRS.map((pair, p) => reactorDays(result, pair, (p ? origin?.request.initial.rx34_age : origin?.request.initial.rx12_age) ?? 0, rules?.cleaning_days ?? CLEAN_DAYS)[day]);
  const views = grades.map((g) => productView(result, g.id));
  const at = campaignAt(draft, day);
  const run = draft.campaigns[at];
  const end = starts[at] + run.days - 1;
  const last = at === draft.campaigns.length - 1;
  const makes = result.days[day].parts.map((p) => dispOf(p.grade, grades)).join(', then ');
  const inQc = Array.from({ length: qcDays }, (_, i) => day - i).filter((d) => d >= 0);
  const limits = lengthLimits(draft, at);
  const dates = formatShortDay(result.days[day].iso);

  const pickRun = (index: number) => { focus.show(index, draft.campaigns[index].grade); setDay(starts[index]); };
  const resize = (days: number) => { focus.change(setLength(draft, at, days), last ? end : starts[at]); };
  const move = (by: number) => {
    const moved = moveCampaign(draft, at, at + by);
    const start = campaignStarts(moved)[at + by];
    focus.change(moved, start);
    setDay(start);
  };

  return (
    <div className="space-y-4">
      <section className="overflow-hidden rounded-2xl bg-[#0a2036] text-white" aria-label={`The plant on ${dates}`}>
        <div className="grid grid-cols-1 gap-x-8 gap-y-6 p-5 lg:grid-cols-[300px_120px_minmax(0,1fr)]">
          <div>
            <h2 className="mb-1 px-2 text-[13px] font-semibold text-slate-300">Reactors</h2>
            {PAIRS.map((pair, p) => <Pair key={pair} name={pair} day={reactors[p]} limit={limit} makes={makes} onClick={() => pickRun(at)} />)}
          </div>

          <div>
            <h2 className="mb-3 text-[13px] font-semibold text-slate-300">In QC</h2>
            <ol className="flex gap-1.5 lg:flex-col" aria-label={`Output of the last ${qcDays} days`}>
              {inQc.map((d, i) => {
                const main = result.days[d].parts[result.days[d].parts.length - 1];
                const tons = result.days[d].parts.reduce((sum, p) => sum + p.tons, 0);
                return (
                  <li key={i} className="flex h-10 min-w-0 flex-1 flex-col items-center justify-center rounded-lg text-xs leading-4 font-semibold tabular-nums transition-colors duration-300 lg:flex-none"
                    style={main ? { background: gradeColor(main.grade), color: gradeInk(main.grade) } : { background: 'rgb(255 255 255 / 0.08)' }}
                    title={`Made on ${formatShortDay(result.days[d].iso)}: ${result.days[d].parts.map((p) => `${dispOf(p.grade, grades)} ${formatRounded(p.tons)} t`).join(', ')}`}>
                    {main && <span className="max-w-full truncate px-1">{dispOf(main.grade, grades)}</span>}
                    <span>{formatRounded(tons)} t</span>
                  </li>
                );
              })}
            </ol>
            <p className="mt-2 text-xs leading-4 text-slate-300">{plural(qcDays, 'day')} until it is in stock</p>
          </div>

          <div className="min-w-0">
            <h2 className="mb-3 text-[13px] font-semibold text-slate-300">Stock, each tank against its highest level in the plan</h2>
            <div className="grid grid-cols-4 items-start gap-3 sm:grid-cols-7">
              {views.map((view) => {
                const high = Math.max(1, ...view.stock);
                const on = focus.group === view.group;
                const due = view.due[day];
                return (
                  <button key={view.group} type="button" aria-pressed={on}
                    aria-label={`${dispOf(view.group, grades)}: ${formatRounded(view.stock[day])} t in stock, ${formatRounded(view.waiting[day])} t of orders waiting`}
                    onClick={() => focus.selectGroup(view.group)}
                    className={`min-w-0 rounded-xl p-1.5 text-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-white ${on ? 'bg-white/15 ring-2 ring-white' : 'hover:bg-white/5'}`}>
                    <span className="block truncate text-[13px] font-semibold">{dispOf(view.group, grades)}</span>
                    <span className="relative mt-1.5 block h-48 overflow-hidden rounded-[18px] border-2 border-white/40">
                      <span className="absolute inset-x-0 bottom-0 transition-[height] duration-300" style={{ height: `${(view.stock[day] / high) * 100}%`, background: gradeColor(view.group) }} />
                      <span className="absolute inset-x-0 top-1/2 -translate-y-1/2 text-[15px] font-semibold tabular-nums [text-shadow:0_1px_4px_#0a2036,0_0_2px_#0a2036]">{formatRounded(view.stock[day])} t</span>
                    </span>
                    <span className={`mt-1.5 block rounded-md px-1 text-xs font-semibold leading-5 tabular-nums ${view.waiting[day] > 0 ? 'bg-red-600 text-white' : 'text-slate-400'}`}>{view.waiting[day] > 0 ? `${formatRounded(view.waiting[day])} t late` : 'none late'}</span>
                    <span className="block text-xs leading-5 text-slate-300">{due.orders.length ? `${plural(due.orders.length, 'order')} today` : '\u00a0'}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
        <div className="border-t border-white/10 px-5 pb-3 pt-4">
          <DayPlayer days={result.days.map((d) => d.iso)} value={Math.min(day, count - 1)} onChange={setDay} label="Day of the plan" today={todayIso()} stepMs={420} dark>
            <div data-film className="relative mb-2 flex h-11 gap-px">
              {draft.campaigns.map((c, i) => (
                <div key={i} className="relative min-w-0" style={{ flex: `${c.days} 0 0` }}>
                  <button type="button" onClick={() => pickRun(i)} aria-pressed={i === at} aria-label={`${dispOf(c.grade, grades)}, ${runDates(plan!, draft, i)}, ${plural(c.days, 'day')}`}
                    className={`h-full w-full overflow-hidden rounded-md text-xs font-semibold leading-4 sm:px-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white ${i === at ? 'ring-2 ring-white' : 'opacity-75 hover:opacity-100'}`}
                    style={{ background: gradeColor(c.grade), color: gradeInk(c.grade) }}>
                    {c.days >= 4 && <span className="hidden truncate sm:block">{dispOf(c.grade, grades)}</span>}<span className="font-normal">{c.days}<span className="hidden sm:inline"> d</span></span>
                  </button>
                  {i < draft.campaigns.length - 1 && (
                    <span className="film-edge" title={`Drag to make ${dispOf(c.grade, grades)} longer or shorter`}
                      onPointerDown={(event) => {
                        const wide = event.currentTarget.closest('[data-film]')!.getBoundingClientRect().width / count;
                        begin(event, 'edge', i, (_, dx) => ({ draft: resizeCampaign(draft, i, c.days + Math.round(dx / wide)), index: i }));
                      }} />
                  )}
                </div>
              ))}
            </div>
          </DayPlayer>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className="card p-5" aria-label="Change the plan">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900"><span className="h-3 w-3 rounded-[3px]" style={{ background: gradeColor(run.grade) }} aria-hidden="true" />{dispOf(run.grade, grades)}, {runDates(plan!, draft, at)}</h2>
              <p className="text-[13px] text-slate-600">What the plant makes on {dates}</p>
            </div>
            <div className="flex items-center gap-1.5">
              <button type="button" className="icon-btn h-9 w-9" disabled={at === 0} aria-label="Move earlier" title="Move earlier" onClick={() => move(-1)}><ArrowLeft className="h-4 w-4" /></button>
              <button type="button" className="icon-btn h-9 w-9" disabled={last} aria-label="Move later" title="Move later" onClick={() => move(1)}><ArrowRight className="h-4 w-4" /></button>
              <span className="mx-1 h-6 w-px bg-slate-200" aria-hidden="true" />
              <button type="button" className="icon-btn h-9 w-9" disabled={run.days <= limits.from} aria-label="One day shorter" onClick={() => resize(run.days - 1)}><Minus className="h-4 w-4" /></button>
              <span className="min-w-14 text-center font-semibold tabular-nums text-slate-900">{plural(run.days, 'day')}</span>
              <button type="button" className="icon-btn h-9 w-9" disabled={run.days >= limits.to} aria-label="One day longer" onClick={() => resize(run.days + 1)}><Plus className="h-4 w-4" /></button>
            </div>
          </div>
          <div className="mt-4 space-y-4">
            <div>
              <h3 className="mb-2 text-[13px] font-semibold text-slate-900">From {dates} to {formatShortDay(result.days[end].iso)}, make</h3>
              <ProductChoice session={session} current={run.grade} options={grades.map((g) => ({ grade: g.id, draft: paintDays(draft, day, end, g.id) }))} onPick={(next) => focus.change(next, day)} columns={3} />
              <EffectNote />
            </div>
            <div>
              <h3 className="text-[13px] font-semibold text-slate-900">Orders on time with another length</h3>
              <LengthChart session={session} focus={{ ...focus, campaign: at }} />
            </div>
          </div>
        </section>
        <section className="card p-5" aria-label="The chosen product">
          <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-slate-900"><span className="h-3 w-3 rounded-[3px]" style={{ background: gradeColor(focus.group) }} aria-hidden="true" />{dispOf(focus.group, grades)}</h2>
          <ProductDetails session={session} focus={focus} mark={{ from: day, days: 1 }} />
        </section>
      </div>
    </div>
  );
}
