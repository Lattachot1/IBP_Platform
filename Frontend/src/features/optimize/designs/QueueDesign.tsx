import { Fragment, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { AlertTriangle, GripVertical, Minus, Plus, Sparkles, Trash2, X } from 'lucide-react';

import { formatRounded, formatShortDay, plural } from '@/lib/format';

import { dispOf, gradeColor, gradeInk } from '../grades';
import { campaignTons } from '../gantt/timeline';
import { CLEAN_DAYS, PAIRS, campaignStarts, conflictDaysOf, moveCampaign, removeCampaign } from '../manualPlan';
import type { PlanSession } from '../PlanSession';
import { changesOf, reactorDays, type ReactorDay } from './board';
import { EffectNote, ProductChoice } from './parts';
import { lengthLimits, newRunDays, paintDays, setLength } from './productView';
import { RunPanel, runDates } from './RunPanel';
import type { Focus } from './useFocus';
import { usePreviewDrag } from './usePreviewDrag';

/** height of a card, and with the gap under it */
const CARD_H = 76;
const PITCH = 104;

/** Design A: the runs in a queue, like songs in a playlist. Drag a card to another place, + and - for its days. */
export function QueueDesign({ session, focus }: { session: PlanSession; focus: Focus }) {
  const { plan, grades, rules, origin, editor } = session;
  const { result } = plan!;
  const [adding, setAdding] = useState<number | null>(null);
  const { held, begin } = usePreviewDrag<'card'>({ draft: plan!.draft, editor, onDrop: (done, i) => focus.show(i, done.campaigns[i].grade) });
  const draft = held?.draft ?? plan!.draft;
  /** where the card in hand was */
  const home = useRef(0);
  const starts = campaignStarts(draft);
  const tons = campaignTons(draft, result);
  const broken = conflictDaysOf(result);
  const changes = changesOf(draft, rules);
  const limit = rules?.max_age_days ?? 60;
  const cleaningDays = rules?.cleaning_days ?? CLEAN_DAYS;
  const reactors = PAIRS.map((pair, p) => ({ pair, days: reactorDays(result, pair, (p ? origin?.request.initial.rx34_age : origin?.request.initial.rx12_age) ?? 0, cleaningDays) }));
  const day = (i: number) => formatShortDay(result.days[Math.min(i, result.days.length - 1)].iso);

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_560px]">
      <section aria-label="Production queue" className="min-w-0">
        <p className="mb-3 text-[13px] text-slate-600">The plant makes these from top to bottom. Drag a card to another place, or add one between two others.</p>
        <ol>
          {draft.campaigns.map((run, i) => {
            const on = held ? held.index === i : focus.campaign === i;
            const mine = held?.index === i;
            const from = starts[i];
            const to = from + run.days - 1;
            const limits = lengthLimits(draft, i);
            const resize = (days: number) => focus.change(setLength(draft, i, days), i === draft.campaigns.length - 1 ? to : from);
            const breaks = Array.from({ length: run.days }, (_, d) => from + d).some((d) => broken.has(d));
            const change = changes[i];
            /** anywhere on the card but its buttons, the grip too */
            const grab = (event: ReactPointerEvent<HTMLLIElement>) => {
              if ((event.target as Element).closest('button')) return;
              focus.show(i, run.grade);
              setAdding(null);
              if (event.pointerType === 'touch') return;
              home.current = i;
              begin(event, 'card', i, (_, __, dy) => {
                const index = Math.max(0, Math.min(draft.campaigns.length - 1, i + Math.round(dy / PITCH)));
                return { draft: moveCampaign(draft, i, index), index };
              });
            };
            return (
              <Fragment key={i}>
                <li
                  onPointerDown={grab}
                  className={`relative flex cursor-grab select-none items-stretch active:cursor-grabbing overflow-hidden rounded-2xl border bg-white transition-shadow ${on ? 'border-slate-900 shadow-[0_0_0_1px_#0f172a]' : 'border-slate-200 hover:border-slate-400'} ${mine ? 'z-20 shadow-[0_18px_40px_rgba(15,23,42,0.28)]' : ''}`}
                  style={{ height: CARD_H, transform: mine && held ? `translateY(${held.dy - (held.index - home.current) * PITCH}px)` : undefined }}
                >
                  <div
                    role="button"
                    tabIndex={0}
                    aria-pressed={on}
                    aria-label={`${dispOf(run.grade, grades)}, ${runDates(plan!, draft, i)}, ${plural(run.days, 'day')}${breaks ? ', breaks a plant rule' : ''}`}
                    className="flex min-w-0 flex-1 touch-pan-y items-stretch text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ube-600"
                    onKeyDown={(event) => focus.onKey(event, i)}
                  >
                    <span className="flex w-14 shrink-0 flex-col sm:w-20 items-center justify-center" style={{ background: gradeColor(run.grade), color: gradeInk(run.grade) }}>
                      <span className="text-2xl font-semibold leading-7 tabular-nums">{run.days}</span>
                      <span className="text-xs leading-4">{run.days === 1 ? 'day' : 'days'}</span>
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col justify-center px-3 sm:px-4">
                      <span className="flex min-w-0 flex-col sm:flex-row sm:items-baseline sm:gap-3">
                        <span className="truncate text-[15px] font-semibold text-slate-900">{dispOf(run.grade, grades)}</span>
                        <span className="shrink-0 text-[13px] text-slate-600">{runDates(plan!, draft, i)}</span>
                      </span>
                      <span className="hidden truncate text-xs leading-5 text-slate-600 sm:block">
                        {formatRounded(tons[i])} t. Days used: {reactors.filter((r) => r.days.slice(from, to + 1).some((d) => d.status === 'prod')).map((r) => `${r.pair} ${r.days[to].to} of ${limit}`).join(', ')}
                      </span>
                    </span>
                    {breaks && <AlertTriangle className="mr-1 h-4 w-4 shrink-0 self-center text-red-600" aria-hidden="true" />}
                  </div>
                  <div className="flex shrink-0 items-center gap-1 pr-2">
                    <button type="button" className="icon-btn" disabled={run.days <= limits.from} aria-label={`${dispOf(run.grade, grades)} one day shorter`} onClick={() => resize(run.days - 1)}><Minus className="h-4 w-4" /></button>
                    <button type="button" className="icon-btn" disabled={run.days >= limits.to} aria-label={`${dispOf(run.grade, grades)} one day longer`} onClick={() => resize(run.days + 1)}><Plus className="h-4 w-4" /></button>
                    <button type="button" className="icon-btn border-transparent" disabled={draft.campaigns.length < 2} aria-label={`Remove ${dispOf(run.grade, grades)}, ${runDates(plan!, draft, i)}`} onClick={() => focus.change(removeCampaign(draft, i), Math.max(0, from - 1))}><Trash2 className="h-4 w-4" /></button>
                    <GripVertical className="hidden h-4 w-4 text-slate-400 sm:block" aria-hidden="true" />
                  </div>
                </li>

                {i < draft.campaigns.length - 1 && (
                  <li className="relative flex items-center gap-3 pl-[27px] text-xs sm:pl-[39px]" style={{ minHeight: PITCH - CARD_H }}>
                    <span className={`absolute inset-y-0 left-[27px] w-0.5 sm:left-[39px] ${change.allowed ? 'bg-slate-300' : 'bg-red-600'}`} aria-hidden="true" />
                    <button
                      type="button"
                      aria-expanded={adding === i}
                      aria-label={`Add a product on ${day(change.day)}`}
                      onClick={() => setAdding(adding === i ? null : i)}
                      className="relative -ml-[10px] flex h-[22px] w-[22px] items-center justify-center rounded-full border border-slate-300 bg-white text-slate-600 hover:border-slate-900 hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ube-600"
                    >
                      {adding === i ? <X className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                    </button>
                    {!change.allowed && <span className="font-medium text-red-700">The plant cannot change from {dispOf(change.from, grades)} to {dispOf(change.to, grades)}</span>}
                    {reactors.map(({ pair, days }) => {
                      const start = days.findIndex((d, n) => d.status === 'clean' && days[n - 1]?.status !== 'clean' && n > from && n <= change.day);
                      return start < 0 && !(i === 0 && days[0].status === 'clean') ? null : <Cleaned key={pair} text={cleaningText(pair, days, Math.max(0, start), day)} />;
                    })}
                  </li>
                )}
                {adding === i && (
                  <li className="unfolds mb-3 sm:ml-14 rounded-xl border border-slate-200 bg-white p-4">
                    <h3 className="mb-2 text-[13px] font-semibold text-slate-900">Add a product from {day(change.day)}</h3>
                    <ProductChoice
                      session={session} current={null}
                      options={grades.filter((g) => g.id !== change.from && g.id !== change.to).map((g) => ({ grade: g.id, draft: paintDays(draft, change.day, change.day + newRunDays(rules, g.id) - 1, g.id) }))}
                      onPick={(next) => { setAdding(null); focus.change(next, change.day); }}
                    />
                    <EffectNote />
                  </li>
                )}
              </Fragment>
            );
          })}
        </ol>
      </section>
      <RunPanel session={session} focus={focus} />
    </div>
  );
}

function cleaningText(pair: string, days: ReactorDay[], start: number, day: (i: number) => string): string {
  let end = start;
  while (days[end + 1]?.status === 'clean') end += 1;
  return `${pair} cleaned ${day(start)} to ${day(end)}, after ${plural(days[start].from, 'day')} used`;
}

const Cleaned = ({ text }: { text: string }) => (
  <span className="inline-flex min-w-0 items-center gap-1.5 truncate text-slate-700"><Sparkles className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />{text}</span>
);
