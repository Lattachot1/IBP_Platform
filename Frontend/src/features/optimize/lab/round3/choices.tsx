import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';

import { useHover } from '@/components/ui/HoverCard';
import type { PlanChoice } from '@/features/plans/api';
import { addDays, daysBetween, mondayOf } from '@/lib/dates';
import { formatShortDay, plural, signed } from '@/lib/format';

import { gradeColor } from '../../grades';
import { campaignAt, type Draft } from '../../manualPlan';
import type { PlanSession } from '../../PlanSession';
import { gradeDays } from '../edits';
import type { Pick } from '../pick';
import { useChoices, type Outcome } from '../useChoices';
import type { DayChoice } from '../useDayChoice';
import { differences, ruleLine } from '../words';

const BETTER = '#0052a3';
const WORSE = '#d9480f';
const MOST_LINES = 4;

export const H3 = ({ children, note }: { children: ReactNode; note?: string }) => (
  <h3 className="text-[13px] font-semibold leading-5 text-slate-900">{children}{note && <span className="block text-xs font-normal leading-4 text-slate-600">{note}</span>}</h3>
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

/** Something that is still being worked out. */
export const Waiting = ({ className = 'h-3 w-7' }: { className?: string }) => (
  <span className={`inline-block animate-pulse rounded bg-slate-200 motion-reduce:animate-none ${className}`} aria-hidden="true" />
);

export const moreOrFewer = (n: number) => (n === 0 ? 'as many as now' : `${Math.abs(n)} ${n > 0 ? 'more' : 'fewer'} than now`);

/** Why a choice is not possible, in a sentence. `needs`: what it takes in general, for when no single rule is to blame. */
function whyNot(session: PlanSession, outcome: Outcome, needs = ''): string {
  const [check] = outcome.breaks;
  if (!check) return `No plan with it keeps the plant rules. ${needs}`;
  const { text, hints } = ruleLine(check, session.rules, session.grades);
  return `${text}.${hints[0] ? ` ${hints[0]}.` : ''}`;
}

/** One sentence about a choice, for a button. */
export function choiceLabel(name: string, outcome: Outcome | undefined): string {
  if (!outcome) return `${name}: not worked out yet`;
  if (!outcome.plan) return `${name}: not possible`;
  return `${name}: ${outcome.total} orders on time, ${moreOrFewer(outcome.onTime)}`;
}

/** What a choice leads to, for the card at the pointer: its orders, and everything else that changes with it. */
export function ChoiceTip({ session, title, outcome, needs }: { session: PlanSession; title: string; outcome: Outcome | undefined; needs?: string }) {
  const { draft, result } = session.plan!;
  if (!outcome) return <><div className="font-semibold text-slate-900">{title}</div><div>Still working it out</div></>;
  if (!outcome.plan) return <><div className="font-semibold text-slate-900">{title}: not possible</div><div>{whyNot(session, outcome, needs)}</div></>;
  const { plan: lines } = differences(result, draft, outcome.plan.draft, session.grades, session.rules?.cleaning_days);
  const late = Math.round(outcome.lateTons);
  return (
    <>
      <div className="font-semibold text-slate-900">{title}</div>
      <div><span className="font-medium text-slate-900">{plural(outcome.total, 'order')} on time</span>, {moreOrFewer(outcome.onTime)}{late !== 0 && `, late ${signed(late)} t`}</div>
      {lines.length > 0 && <ul className="mt-1 list-disc pl-4 leading-[18px]">{lines.slice(0, MOST_LINES).map((line) => <li key={line}>{line}</li>)}{lines.length > MOST_LINES && <li>and {lines.length - MOST_LINES} more</li>}</ul>}
    </>
  );
}

export interface ChoiceItem {
  key: string;
  /** under the column */
  label: string;
  name: string;
  outcome: Outcome | undefined;
  /** as it is now */
  now?: boolean;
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
    <div className="flex" style={{ height: height + 20 }}>
      {items.map((item) => {
        const n = item.outcome?.plan ? item.outcome.onTime : 0;
        const size = n === 0 ? 0 : Math.max(3, Math.abs(n) * unit);
        const impossible = !!item.outcome && !item.outcome.plan;
        return (
          <button
            key={item.key} type="button" aria-label={item.now ? `${item.name}, as it is now` : choiceLabel(item.name, item.outcome)}
            aria-disabled={item.now || impossible}
            onClick={() => { if (!item.now) item.onPick(); }}
            onPointerMove={(event) => { if (!item.now) onHover(event, <ChoiceTip session={session} title={item.name} outcome={item.outcome} />); }}
            onPointerLeave={onLeave}
            className={`relative min-w-0 flex-1 rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-ube-600 ${item.now ? 'cursor-default bg-slate-100' : impossible ? 'cursor-not-allowed' : 'hover:bg-slate-100'}`}
          >
            <span className="absolute inset-x-0 border-t border-slate-300" style={{ top: zero }} />
            {size > 0 && <span className={`absolute left-1/2 w-[min(20px,60%)] -translate-x-1/2 ${n > 0 ? 'rounded-t' : 'rounded-b'}`} style={{ background: n > 0 ? BETTER : WORSE, height: size, top: n > 0 ? zero - size : zero }} />}
            {!item.now && (
              <span className={`absolute inset-x-0 text-center text-[11px] font-medium tabular-nums leading-[14px] ${impossible ? 'text-slate-500' : 'text-slate-800'}`} style={{ top: n >= 0 ? zero - size - 15 : zero + size + 1 }}>
                {!item.outcome ? <Waiting className="h-2.5 w-4" /> : impossible ? 'no' : signed(n)}
              </span>
            )}
            <span className={`absolute inset-x-0 bottom-0 text-center text-[11px] tabular-nums leading-5 ${item.now ? 'font-semibold text-slate-900' : impossible ? 'text-slate-400' : 'text-slate-600'}`}>{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Another product on the days of a run, or on days marked by the planner: one button for each, with what the orders would do. */
export function ProductChoices({ session, pick, title, options, first, onHover, onLeave }: {
  session: PlanSession; pick: Pick; title: string;
  /** the products to choose from, with the choice to ask about */
  options: Record<string, PlanChoice>;
  /** a day the new run will cover */
  first: number;
  onHover: ShowTip; onLeave: () => void;
}) {
  const { grades } = session;
  const outcomes = useChoices(session, options);
  return (
    <div>
      <H3 note="Orders on time, more or fewer than now">{title}</H3>
      <div className="mt-2 grid grid-cols-2 gap-1.5">
        {grades.filter((g) => options[g.id]).map((g) => {
          const outcome = outcomes[g.id];
          const n = outcome?.onTime ?? 0;
          const impossible = !!outcome && !outcome.plan;
          return (
            <button key={g.id} type="button" aria-label={choiceLabel(g.disp, outcome)} aria-disabled={impossible}
              onClick={() => {
                if (outcome?.plan) pick.take(outcome.plan, g.id, first);
                else if (outcome) pick.say({ text: `${g.disp} is not possible here. ${whyNot(session, outcome)}` });
              }}
              onPointerMove={(event) => onHover(event, <ChoiceTip session={session} title={g.disp} outcome={outcome} />)}
              onPointerLeave={onLeave}
              className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-ube-600 ${impossible ? 'cursor-not-allowed border-slate-200 bg-slate-50' : 'border-slate-300 hover:border-slate-500'}`}>
              <span className="w-1.5 shrink-0 self-stretch rounded-full" style={{ background: gradeColor(g.id), opacity: impossible ? 0.35 : 1 }} aria-hidden="true" />
              <span className="min-w-0 flex-1 leading-4">
                <span className={`block truncate text-[13px] font-medium ${impossible ? 'text-slate-500' : 'text-slate-900'}`}>{g.disp}</span>
                <span className={`block whitespace-nowrap text-xs tabular-nums ${impossible ? 'text-slate-500' : n > 0 ? 'font-medium text-ube-700' : n < 0 ? 'font-medium text-rose-700' : 'text-slate-600'}`}>
                  {!outcome ? <Waiting /> : impossible ? 'not possible' : n === 0 ? 'same' : `${Math.abs(n)} ${n > 0 ? 'more' : 'fewer'}`}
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
export const mostOf = (choice: DayChoice) => Math.max(1, ...choice.days.map((d) => Math.abs(choice.outcome(d)?.plan ? choice.outcome(d)!.onTime : 0)));

/** What the day under the pointer does, or as long as there is none, what all of them together say. */
export function DayWords({ session, choice, day, hint }: { session: PlanSession; choice: DayChoice; day: number | null; hint?: string }) {
  const { result } = session.plan!;
  if (day === null || !choice.days.includes(day)) return <p className="text-[13px] leading-5 text-slate-800" role="status">{hint} {choice.summary}</p>;
  const date = formatShortDay(result.days[day].iso);
  return (
    <div className="text-xs leading-5 text-slate-700">
      {day === choice.now ? <><div className="font-semibold text-slate-900">{date}</div><div>As it is now</div></>
        : choice.already(day) ? <><div className="font-semibold text-slate-900">{date}</div><div>It is made on these days already</div></>
          : <ChoiceTip session={session} title={`Start on ${date}`} outcome={choice.outcome(day)} needs={choice.needs} />}
    </div>
  );
}

/** The days to choose from, as a small calendar: a number for each day, and the product that is made on it now. */
export function DayGrid({ session, choice, onDay }: {
  session: PlanSession; choice: DayChoice;
  /** the day under the pointer */
  onDay: (day: number | null) => void;
}) {
  const { draft, result } = session.plan!;
  const [first, last] = [choice.days[0], choice.days[choice.days.length - 1]];
  const monday = daysBetween(result.start_date, mondayOf(result.days[first].iso));
  const weeks = Array.from({ length: Math.ceil((last - monday + 1) / 7) }, (_, w) => monday + w * 7);
  const most = mostOf(choice);
  return (
    <div>
      <div className="grid grid-cols-7 text-center text-[11px] leading-5 text-slate-500" aria-hidden="true">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <span key={d}>{d}</span>)}</div>
      <div className="grid grid-cols-7 gap-0.5" onPointerLeave={() => onDay(null)}>
        {weeks.flatMap((week) => Array.from({ length: 7 }, (_, i) => {
          const d = week + i;
          const iso = addDays(result.start_date, d);
          const date = iso.endsWith('-01') ? formatShortDay(iso) : String(Number(iso.slice(8)));
          if (d < first || d > last) return <span key={d} className="h-[42px] pt-0.5 text-center text-[11px] leading-4 text-slate-300">{d >= 0 && d < result.days.length ? date : ''}</span>;
          const [outcome, now, already] = [choice.outcome(d), d === choice.now, choice.already(d)];
          const impossible = !!outcome && !outcome.plan;
          const still = now || already;
          const made = draft.campaigns[campaignAt(draft, d)].grade;
          return (
            <button
              key={d} type="button" aria-disabled={still || impossible} aria-current={now ? 'date' : undefined}
              aria-label={now ? `${formatShortDay(iso)}, as it is now` : already ? `${formatShortDay(iso)}, already made` : choiceLabel(formatShortDay(iso), outcome)}
              onClick={() => choice.choose(d)}
              onPointerMove={() => onDay(d)}
              onFocus={() => onDay(d)}
              className={`relative h-[42px] overflow-hidden rounded-md border pb-1 text-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-ube-600 ${now ? 'cursor-default border-slate-900 bg-white' : still || impossible ? 'cursor-not-allowed border-transparent bg-slate-50' : 'border-slate-200 hover:border-slate-600'}`}
              style={{ background: outcome?.plan && !still ? tintOf(outcome.onTime, most) : undefined }}
            >
              <span className={`block pt-0.5 text-[11px] leading-[14px] ${impossible ? 'text-slate-400' : 'text-slate-600'}`}>{date}</span>
              <span className={`block text-[13px] leading-4 tabular-nums ${still || impossible ? 'text-slate-500' : 'font-semibold text-slate-900'}`}>
                {now ? 'now' : already ? '' : !outcome ? <Waiting className="h-2.5 w-4" /> : impossible ? 'no' : signed(outcome.onTime)}
              </span>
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
