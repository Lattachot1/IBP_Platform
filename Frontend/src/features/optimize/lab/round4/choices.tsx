import { useEffect, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';

import { AlertTriangle } from 'lucide-react';

import { useHover } from '@/components/ui/HoverCard';
import { addDays, daysBetween, mondayOf } from '@/lib/dates';
import { formatShortDay, plural, signed } from '@/lib/format';

import { dispOf, gradeColor } from '../../grades';
import { campaignAt, type Draft } from '../../manualPlan';
import type { PlanSession } from '../../PlanSession';
import { gradeDays } from '../edits';
import type { Pick } from '../pick';
import type { Outcome } from '../useChoices';
import { differences, onTimeWords } from '../words';
import type { Edit } from './edits';
import { whyNot, type Days } from './useDays';
import { needsAnswer, otherLosses, undoneBy, useOutcomes, type Planner } from './usePlanner';
import { usePress } from './usePress';

const BETTER = '#0052a3';
const WORSE = '#d9480f';
const MOST_LINES = 6;

export const H3 = ({ children, note }: { children: ReactNode; note?: string }) => (
  <h3 className="text-[13px] font-semibold leading-5 text-slate-900">{children}{note && <span className="block text-xs font-normal leading-4 text-slate-700">{note}</span>}</h3>
);

type ShowTip = (event: ReactPointerEvent<HTMLElement>, content: ReactNode) => void;
/** px a tip may need beside the panel */
const TIP_W = 340;

/** Tips of the side panel stand beside it, so that they cover none of its buttons. */
export function usePanelTip() {
  const { hover, show, hide } = useHover();
  const tip: ShowTip = (event, content) => {
    const edge = event.currentTarget.closest('aside')?.getBoundingClientRect().left ?? 0;
    show(edge > TIP_W ? { clientX: edge, clientY: event.clientY, beside: true } : event, content);
  };
  return { hover, show: tip, hide };
}

/** A finger instead of a mouse: nothing is dragged in small places. */
export function useCoarse(): boolean {
  const [coarse, setCoarse] = useState(false);
  useEffect(() => setCoarse(!!window.matchMedia?.('(pointer: coarse)').matches), []);
  return coarse;
}

/** Something that is still being worked out. */
export const Waiting = ({ className = 'h-3 w-7' }: { className?: string }) => (
  <span className={`inline-block animate-pulse rounded bg-slate-200 motion-reduce:animate-none ${className}`} aria-hidden="true" />
);

const names = (list: string[]) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);

export const moreOrFewer = (n: number) => (n === 0 ? 'as many as now' : `${Math.abs(n)} ${n > 0 ? 'more' : 'fewer'} than now`);

/** What a choice costs beside the orders: something the planner has set goes back, or another run goes away or gets a good deal shorter. */
const alsoCosts = (session: PlanSession, edit: Edit, outcome: Outcome | undefined): string[] =>
  (outcome?.plan ? [...undoneBy(session, edit, outcome.plan), ...otherLosses(session, edit, outcome.plan).map((loss) => loss.text)] : []);
export const isDear = (session: PlanSession, edit: Edit, outcome: Outcome | undefined) => alsoCosts(session, edit, outcome).length > 0;

/** A finger cannot point at a choice first: one that costs more than its number says asks before it is done. What needs an answer from everybody has a question of its own. */
export function useAsk(session: PlanSession, pick: Pick) {
  const coarse = useCoarse();
  return (name: string, edit: Edit, outcome: Outcome | undefined, run: () => void) => {
    const costs = coarse && outcome?.plan && !needsAnswer(session, edit, outcome.plan) ? alsoCosts(session, edit, outcome) : [];
    if (costs.length) pick.say({ text: `${name}: ${onTimeWords(outcome!.onTime)}. ${costs.join('. ')}.`, action: { label: 'Do it', run }, stays: true });
    else run();
  };
}

export const DearMark = ({ className = 'h-3 w-3' }: { className?: string }) => <AlertTriangle className={`inline shrink-0 text-amber-700 ${className}`} strokeWidth={2.5} aria-hidden="true" />;

/** One sentence about a choice, for a button. */
export function choiceLabel(name: string, outcome: Outcome | undefined, dear = false): string {
  if (!outcome) return `${name}: not worked out yet`;
  if (!outcome.plan) return `${name}: not possible`;
  return `${name}: ${outcome.total} orders on time, ${moreOrFewer(outcome.onTime)}${dear ? ', and it changes other runs' : ''}`;
}

/** What the mark on a choice means, where one is marked. */
export const DearNote = ({ on = 'it' }: { on?: string }) => (
  <p className="mt-1.5 flex gap-1.5 text-xs leading-4 text-slate-700"><DearMark className="mt-0.5 h-3.5 w-3.5" /><span>Another run goes away or loses 2 days or more. {useCoarse() ? 'Tap' : 'Point at'} {on} to see which.</span></p>
);

/** What a choice leads to, for the card at the pointer: its orders, and everything else that changes with it. */
export function ChoiceTip({ session, title, edit, outcome, needs }: { session: PlanSession; title: string; edit: Edit; outcome: Outcome | undefined; needs?: string }) {
  const { draft, result } = session.plan!;
  if (!outcome) return <><div className="font-semibold text-slate-900">{title}</div><div>Still working it out</div></>;
  if (!outcome.plan) return <><div className="font-semibold text-slate-900">{title}: not possible</div><div>{needs ?? whyNot(session, outcome)}</div></>;
  const { plan: lines, gone } = differences(result, draft, outcome.plan.draft, session.grades, session.rules?.cleaning_days);
  const undone = undoneBy(session, edit, outcome.plan);
  const late = Math.round(outcome.lateTons);
  return (
    <>
      <div className="font-semibold text-slate-900">{title}</div>
      <div><span className="font-medium text-slate-900">{plural(outcome.total, 'order')} on time</span>, {moreOrFewer(outcome.onTime)}{late !== 0 && `, late ${signed(late)} t`}</div>
      {undone.map((line) => <div key={line} className="mt-1 flex gap-1.5 font-medium leading-[18px] text-amber-900"><DearMark className="mt-0.5 h-3.5 w-3.5" /><span>{line}</span></div>)}
      {lines.length > 0 && <ul className="mt-1 list-disc pl-4 leading-[18px]">{lines.slice(0, MOST_LINES).map((line, i) => <li key={line} className={i < gone ? 'font-medium text-rose-800' : undefined}>{line}</li>)}{lines.length > MOST_LINES && <li>and {lines.length - MOST_LINES} more</li>}</ul>}
    </>
  );
}

export interface ChoiceItem {
  key: string;
  /** under the column */
  label: string;
  name: string;
  edit: Edit;
  outcome: Outcome | undefined;
  /** as it is now */
  now?: boolean;
  /** pressed, and still being worked out */
  waiting?: boolean;
  onPick: () => void;
}

/** Columns up and down from "as it is now": what each choice does to the orders on time. */
export function ChoiceColumns({ session, items, room = 44, onHover, onLeave }: {
  session: PlanSession; items: ChoiceItem[];
  /** px for the longest column */
  room?: number;
  onHover: ShowTip; onLeave: () => void;
}) {
  const values = items.map((i) => (i.outcome?.plan ? i.outcome.onTime : 0));
  const [up, down] = [Math.max(0, ...values), Math.max(0, ...values.map((v) => -v))];
  const unit = room / Math.max(1, up + down);
  const zero = 16 + up * unit;
  const height = zero + down * unit + 16;
  return (
    <div className="mt-2 flex" style={{ height: height + 20 }}>
      {items.map((item) => {
        const n = item.outcome?.plan ? item.outcome.onTime : 0;
        const size = n === 0 ? 0 : Math.max(3, Math.abs(n) * unit);
        const impossible = !!item.outcome && !item.outcome.plan;
        const dear = !item.now && isDear(session, item.edit, item.outcome);
        return (
          <button
            key={item.key} type="button" aria-label={item.now ? `${item.name}, as it is now` : choiceLabel(item.name, item.outcome, dear)}
            aria-disabled={item.now || impossible} aria-busy={!!item.waiting}
            onClick={() => { if (!item.now) item.onPick(); }}
            onPointerMove={(event) => { if (!item.now) onHover(event, <ChoiceTip session={session} title={item.name} edit={item.edit} outcome={item.outcome} />); }}
            onPointerLeave={onLeave}
            className={`relative min-w-0 flex-1 rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-ube-600 ${item.now ? 'cursor-default bg-slate-100' : impossible ? 'cursor-not-allowed' : item.waiting ? 'bg-ube-100' : 'hover:bg-slate-100'}`}
          >
            <span className="absolute inset-x-0 border-t border-slate-300" style={{ top: zero }} />
            {size > 0 && <span className={`absolute left-1/2 w-[min(20px,60%)] -translate-x-1/2 ${n > 0 ? 'rounded-t' : 'rounded-b'}`} style={{ background: n > 0 ? BETTER : WORSE, height: size, top: n > 0 ? zero - size : zero }} />}
            {!item.now && (
              <span className={`absolute inset-x-0 text-center text-xs font-medium tabular-nums leading-[14px] ${impossible ? 'text-slate-600' : 'text-slate-800'}`} style={{ top: n >= 0 ? zero - size - 15 : zero + size + 1 }}>
                {!item.outcome ? <Waiting className="h-2.5 w-4" /> : impossible ? 'no' : signed(n)}{dear && <DearMark className="-mr-1 mb-0.5 ml-px h-2.5 w-2.5" />}
              </span>
            )}
            <span className={`absolute inset-x-0 bottom-0 text-center text-xs tabular-nums leading-5 ${item.now ? 'font-semibold text-slate-900' : impossible ? 'text-slate-500' : 'text-slate-700'}`}>{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Another product on the days of a run, or on days marked by the planner: one button for each, with what the orders would do. */
export function ProductChoices({ session, pick, planner, title, options, onHover, onLeave }: {
  session: PlanSession; pick: Pick; planner: Planner; title: string;
  /** the products to choose from, with the change each one is */
  options: Record<string, Edit>;
  onHover: ShowTip; onLeave: () => void;
}) {
  const { grades } = session;
  const outcomes = useOutcomes(session, options);
  const ask = useAsk(session, pick);
  const { waiting, press } = usePress<string>(session, title, (id) => outcomes[id], (id) => {
    const [name, edit, outcome] = [dispOf(id, grades), options[id], outcomes[id]!];
    if (outcome.plan) ask(name, edit, outcome, () => planner.take(edit, outcome.plan!));
    else pick.say({ text: `${name} is not possible here. ${whyNot(session, outcome)}`, action: { label: `Use ${name} anyway`, run: () => planner.force(edit) } });
  });
  return (
    <div>
      <H3 note="Orders on time, more or fewer than now">{title}</H3>
      <div className="mt-2 grid grid-cols-2 gap-1.5">
        {grades.filter((g) => options[g.id]).map((g) => {
          const outcome = outcomes[g.id];
          const n = outcome?.onTime ?? 0;
          const impossible = !!outcome && !outcome.plan;
          const edit = options[g.id];
          const dear = isDear(session, edit, outcome);
          return (
            <button key={g.id} type="button" aria-label={choiceLabel(g.disp, outcome, dear)} aria-disabled={impossible}
              aria-busy={waiting === g.id} onClick={() => press(g.id)}
              onPointerMove={(event) => onHover(event, <ChoiceTip session={session} title={g.disp} edit={edit} outcome={outcome} />)}
              onPointerLeave={onLeave}
              className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-ube-600 ${impossible ? 'cursor-not-allowed border-slate-200 bg-slate-50' : waiting === g.id ? 'border-ube-600 bg-ube-100' : 'border-slate-300 hover:border-slate-500'}`}>
              <span className="w-1.5 shrink-0 self-stretch rounded-full" style={{ background: gradeColor(g.id), opacity: impossible ? 0.35 : 1 }} aria-hidden="true" />
              <span className="min-w-0 flex-1 leading-4">
                <span className={`block truncate text-[13px] font-medium ${impossible ? 'text-slate-600' : 'text-slate-900'}`}>{g.disp}</span>
                <span className={`block whitespace-nowrap text-xs tabular-nums ${impossible ? 'text-slate-600' : n > 0 ? 'font-medium text-ube-700' : n < 0 ? 'font-medium text-rose-700' : 'text-slate-700'}`}>
                  {!outcome ? <Waiting /> : impossible ? 'not possible' : n === 0 ? 'same' : `${Math.abs(n)} ${n > 0 ? 'more' : 'fewer'}`}{dear && <DearMark className="mb-0.5 ml-1 h-3 w-3" />}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Blue for more orders on time, orange for fewer, the stronger the more; white for as many as now. */
export function tintOf(onTime: number, most: number): string {
  if (onTime === 0) return '#ffffff';
  return `color-mix(in srgb, ${onTime > 0 ? BETTER : WORSE} ${Math.round(12 + 30 * Math.min(1, Math.abs(onTime) / Math.max(1, most)))}%, white)`;
}

/** The most orders one of the days brings or costs, for the strength of the colors. */
export const mostOf = (choice: Days) => Math.max(1, ...choice.days.map((d) => Math.abs(choice.outcome(d)?.plan ? choice.outcome(d)!.onTime : 0)));

/** What the day under the pointer does, or as long as there is none, what all of them together say. */
export function DayWords({ session, choice, day, hint }: { session: PlanSession; choice: Days; day: number | null; hint?: string }) {
  const { result } = session.plan!;
  if (day === null || !choice.days.includes(day)) {
    return (
      <div className="space-y-1">
        <p className="text-[13px] leading-5 text-slate-800" role="status">{hint} {choice.summary}</p>
        {choice.refused.map(({ why, days }) => <p key={why} className="text-xs leading-4 text-slate-700"><span className="font-semibold text-slate-900">No on {days.length < 4 ? names(days.map((d) => formatShortDay(result.days[d].iso))) : `${days.length} days`}:</span> {why}</p>)}
      </div>
    );
  }
  const date = formatShortDay(result.days[day].iso);
  return (
    <div className="text-xs leading-5 text-slate-700">
      {day === choice.now ? <><div className="font-semibold text-slate-900">{date}</div><div>As it is now</div></>
        : choice.already(day) ? <><div className="font-semibold text-slate-900">{date}</div><div>It is made on these days already</div></>
          : <ChoiceTip session={session} title={`Start on ${date}`} edit={choice.editOf(day)} outcome={choice.outcome(day)} needs={choice.reason(day)} />}
    </div>
  );
}

/** Pressing one of the days to choose from. */
export function usePressDay(session: PlanSession, pick: Pick, choice: Days) {
  const ask = useAsk(session, pick);
  return usePress<number>(session, `${choice.what} ${choice.title} ${choice.now}`, choice.outcome, (day) =>
    ask(formatShortDay(session.plan!.result.days[day].iso), choice.editOf(day), choice.outcome(day), () => choice.choose(day)));
}

/** The days to choose from, as a small calendar: a number for each day, and the product that is made on it now. */
export function DayGrid({ session, pick, choice, onDay }: {
  session: PlanSession; pick: Pick; choice: Days;
  /** the day under the pointer */
  onDay: (day: number | null) => void;
}) {
  const { draft, result } = session.plan!;
  const [first, last] = [choice.days[0], choice.days[choice.days.length - 1]];
  const monday = daysBetween(result.start_date, mondayOf(result.days[first].iso));
  const weeks = Array.from({ length: Math.ceil((last - monday + 1) / 7) }, (_, w) => monday + w * 7);
  const most = mostOf(choice);
  const { waiting, press } = usePressDay(session, pick, choice);
  return (
    <div>
      <div className="grid grid-cols-7 text-center text-xs leading-5 text-slate-600" aria-hidden="true">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <span key={d}>{d}</span>)}</div>
      <div className="grid grid-cols-7 gap-0.5" onPointerLeave={() => onDay(null)}>
        {weeks.flatMap((week) => Array.from({ length: 7 }, (_, i) => {
          const d = week + i;
          const iso = addDays(result.start_date, d);
          const date = iso.endsWith('-01') ? formatShortDay(iso) : String(Number(iso.slice(8)));
          if (d < first || d > last) return <span key={d} className="h-[42px] pt-0.5 text-center text-xs leading-4 text-slate-300">{d >= 0 && d < result.days.length ? date : ''}</span>;
          const [outcome, now, already] = [choice.outcome(d), d === choice.now, choice.already(d)];
          const impossible = !!outcome && !outcome.plan;
          const still = now || already;
          const made = draft.campaigns[campaignAt(draft, d)].grade;
          const dear = !still && isDear(session, choice.editOf(d), outcome);
          return (
            <button
              key={d} type="button" aria-disabled={still || impossible} aria-current={now ? 'date' : undefined}
              aria-label={now ? `${formatShortDay(iso)}, as it is now` : already ? `${formatShortDay(iso)}, already made` : choiceLabel(formatShortDay(iso), outcome, dear)}
              aria-busy={waiting === d}
              onClick={() => { if (!still) press(d); }}
              onPointerMove={() => onDay(d)}
              onFocus={() => onDay(d)}
              className={`relative h-[42px] overflow-hidden rounded-md border pb-1 text-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-ube-600 ${now ? 'cursor-default border-slate-900 bg-white' : still || impossible ? 'cursor-not-allowed border-transparent bg-slate-50' : waiting === d ? 'border-ube-600 bg-ube-100' : 'border-slate-200 hover:border-slate-600'}`}
              style={{ background: outcome?.plan && !still ? tintOf(outcome.onTime, most) : undefined }}
            >
              <span className={`block pt-0.5 text-xs leading-[14px] ${impossible ? 'text-slate-500' : 'text-slate-700'}`}>{date}</span>
              <span className={`block text-[13px] leading-4 tabular-nums ${still || impossible ? 'text-slate-600' : 'font-semibold text-slate-900'}`}>
                {now ? 'now' : already ? '' : !outcome ? <Waiting className="h-2.5 w-4" /> : impossible ? 'no' : signed(outcome.onTime)}
              </span>
              {dear && <span className="absolute right-px top-px leading-[10px]"><DearMark className="h-2.5 w-2.5" /></span>}
              <span className="absolute inset-x-0 bottom-0 h-1" style={{ background: gradeColor(made) }} aria-hidden="true" />
            </button>
          );
        }))}
      </div>
    </div>
  );
}

/** The runs of a plan as one thin bar. With another plan to compare, the days that differ are strong. */
export function MiniPlan({ draft, against, from = 0, height = 12, label }: { draft: Draft; against?: Draft; from?: number; height?: number; label: string }) {
  const [days, other] = [gradeDays(draft.campaigns), against && gradeDays(against.campaigns)];
  const parts: { grade: string; strong: boolean; from: number; days: number }[] = [];
  days.forEach((grade, d) => {
    if (d < from) return;
    const strong = !!other && other[d] !== grade;
    const last = parts[parts.length - 1];
    if (last && last.grade === grade && last.strong === strong) last.days += 1;
    else parts.push({ grade, strong, from: d, days: 1 });
  });
  return (
    <svg role="img" aria-label={label} className="block w-full rounded-[3px]" height={height} viewBox={`${from} 0 ${days.length - from} 1`} preserveAspectRatio="none">
      {parts.map((p) => <rect key={p.from} x={p.from} width={p.days} y={0} height={1} fill={gradeColor(p.grade)} opacity={other && !p.strong ? 0.28 : 1} stroke="#ffffff" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />)}
    </svg>
  );
}
