import { useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Minus, Plus, Trash2 } from 'lucide-react';

import { formatRounded, formatShortDay, plural } from '@/lib/format';

import { dispOf, gradeColor, gradeInk } from '../grades';
import { CLEAN_DAYS, PAIRS, campaignStarts, conflictDaysOf, moveCampaign, removeCampaign, resizeCampaign } from '../manualPlan';
import type { PlanSession } from '../PlanSession';
import { dragRun, reactorDays } from './board';
import { Key, LATE, isMonday } from './charts';
import { longDay, reactorWords } from './layers';
import { lengthLimits, productView, setLength } from './productView';
import { RunPanel, runDates } from './RunPanel';
import type { Focus } from './useFocus';
import { usePreviewDrag } from './usePreviewDrag';

const SIZE = 680;
const C = SIZE / 2;
/** degrees left open at the top, between the last day and the first */
const OPEN = 22;
const RUNS = [226, 296] as const;
const WAITING = [204, 222] as const;
const PAIR_RINGS = [[172, 198], [140, 166]] as const;

const point = (r: number, degrees: number) => {
  const a = ((degrees - 90) * Math.PI) / 180;
  return [C + r * Math.cos(a), C + r * Math.sin(a)] as const;
};
const xy = (r: number, degrees: number) => point(r, degrees).map((v) => v.toFixed(2)).join(' ');

/** A piece of a ring from one angle to another, with a small gap on both sides. */
function piece([inner, outer]: readonly [number, number], from: number, to: number, gap = 0): string {
  const [a, b] = [(r: number) => from + (gap / r) * 57.3, (r: number) => to - (gap / r) * 57.3];
  const large = to - from > 180 ? 1 : 0;
  return `M${xy(outer, a(outer))}A${outer} ${outer} 0 ${large} 1 ${xy(outer, b(outer))}L${xy(inner, b(inner))}A${inner} ${inner} 0 ${large} 0 ${xy(inner, a(inner))}Z`;
}

/** Design B: the plan as one wheel, clockwise from the first day. The chosen run is changed in the middle. */
export function WheelDesign({ session, focus }: { session: PlanSession; focus: Focus }) {
  const { plan, grades, rules, origin, editor } = session;
  const { result } = plan!;
  const wheel = useRef<SVGSVGElement>(null);
  const [day, setDay] = useState<number | null>(null);
  const { held, begin } = usePreviewDrag<'edge' | 'run'>({ draft: plan!.draft, editor, onDrop: (done, i) => focus.show(i, done.campaigns[i].grade) });

  const draft = held?.draft ?? plan!.draft;
  const count = result.days.length;
  const at = (d: number) => OPEN / 2 + (d / count) * (360 - OPEN);
  const starts = campaignStarts(draft);
  const broken = conflictDaysOf(result);
  const limit = rules?.max_age_days ?? 60;
  const reactors = PAIRS.map((pair, p) => reactorDays(result, pair, (p ? origin?.request.initial.rx34_age : origin?.request.initial.rx12_age) ?? 0, rules?.cleaning_days ?? CLEAN_DAYS));
  const view = productView(result, focus.group);
  const mostWaiting = Math.max(1, ...grades.flatMap((g) => productView(result, g.id).waiting));
  const index = held ? held.index : focus.campaign;
  const run = index === null ? null : draft.campaigns[index];

  /** the day under the pointer, with its fraction */
  const dayOf = (event: { clientX: number; clientY: number }) => {
    const box = wheel.current!.getBoundingClientRect();
    const degrees = (Math.atan2(event.clientY - box.top - box.height / 2, event.clientX - box.left - box.width / 2) * 180) / Math.PI + 90;
    return (((degrees + 360) % 360) - OPEN / 2) / (360 - OPEN) * count;
  };
  const near = (event: { clientX: number; clientY: number }) => {
    const box = wheel.current!.getBoundingClientRect();
    return (Math.hypot(event.clientX - box.left - box.width / 2, event.clientY - box.top - box.height / 2) / box.width) * SIZE;
  };
  const resize = (days: number) => focus.change(setLength(draft, index!, days), index === draft.campaigns.length - 1 ? starts[index!] + run!.days - 1 : starts[index!]);
  const move = (by: number) => {
    const moved = moveCampaign(draft, index!, index! + by);
    focus.change(moved, campaignStarts(moved)[index! + by]);
  };

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_540px]">
      <section className="card min-w-0 self-start p-4" aria-label="Plan wheel">
        <p className="min-h-10 text-center text-[13px] leading-5 text-slate-600">
          {day === null ? <>Clockwise from {formatShortDay(result.start_date)}. Click a run to change it, drag its ends to change its length, or drag it along the wheel.</> : (
            <>
              <strong className="font-semibold text-slate-900">{longDay(result.days[day].iso)}</strong>: {result.days[day].parts.map((p) => `${dispOf(p.grade, grades)} ${formatRounded(p.tons)} t`).join(' and ') || 'no output'}.<br />
              {PAIRS.map((pair, p) => `${pair}: ${reactorWords(reactors[p][day], limit).toLowerCase()}`).join('. ')}.
            </>
          )}
        </p>
        <div className="relative mx-auto aspect-square w-full max-w-[680px]">
          <svg
            ref={wheel} viewBox={`0 0 ${SIZE} ${SIZE}`} className="block h-full w-full select-none"
            onPointerMove={(event) => { const d = Math.floor(dayOf(event)); setDay(near(event) > 130 && d >= 0 && d < count ? d : null); }}
            onPointerLeave={() => setDay(null)}
          >
            {day !== null && <path d={piece([136, 320], at(day), at(day + 1))} fill="#bae0fd" opacity={0.55} />}
            {result.days.map((d, i) => {
              const monday = isMonday(d.iso);
              const month = i === 0 || d.iso.endsWith('-01');
              const [x, y] = point(month ? 326 : 312, at(i + 0.5));
              return (
                <g key={d.iso}>
                  <line {...line(298, monday || month ? 306 : 302, at(i))} stroke={monday || month ? '#475569' : '#cbd5e1'} />
                  {(monday || month) && <text x={x} y={y} dy="0.35em" textAnchor="middle" fontSize={12} fontWeight={month ? 600 : 400} fill={month ? '#0f172a' : '#475569'}>{month ? formatShortDay(d.iso) : Number(d.iso.slice(8))}</text>}
                </g>
              );
            })}

            {draft.campaigns.map((c, i) => {
              const on = index === i;
              const [from, to] = [at(starts[i]), at(starts[i] + c.days)];
              const [x, y] = point(261, (from + to) / 2);
              const long = c.days >= 3;
              const breaks = Array.from({ length: c.days }, (_, d) => starts[i] + d).some((d) => broken.has(d));
              return (
                <g
                  key={i} role="button" tabIndex={0} aria-pressed={on}
                  aria-label={`${dispOf(c.grade, grades)}, ${runDates(plan!, draft, i)}, ${plural(c.days, 'day')}${breaks ? ', breaks a plant rule' : ''}`}
                  className="wheel-run cursor-grab outline-none active:cursor-grabbing"
                  onKeyDown={(event) => focus.onKey(event as never, i)}
                  onPointerDown={(event) => {
                    focus.show(i, c.grade);
                    const first = dayOf(event);
                    begin(event, 'run', i, (e) => dragRun(draft, i, dayOf(e) - first, c.grade));
                  }}
                >
                  <path d={piece(on ? [RUNS[0] - 2, RUNS[1] + 4] : RUNS, from, to, 1.5)} fill={gradeColor(c.grade)} stroke={on ? '#0f172a' : 'none'} strokeWidth={3} strokeLinejoin="round" />
                  {breaks && <path d={piece([RUNS[1] - 5, RUNS[1]], from, to, 1.5)} fill={LATE} />}
                  <text x={x} y={y} textAnchor="middle" fill={gradeInk(c.grade)} className="pointer-events-none">
                    {long && <tspan x={x} dy="-0.1em" fontSize={12.5} fontWeight={600}>{dispOf(c.grade, grades)}</tspan>}
                    <tspan x={x} dy={long ? '1.25em' : '0.35em'} fontSize={12}>{c.days > 1 ? `${c.days} d` : ''}</tspan>
                  </text>
                </g>
              );
            })}

            <circle cx={C} cy={C} r={(WAITING[0] + WAITING[1]) / 2} fill="none" stroke="#f1f5f9" strokeWidth={WAITING[1] - WAITING[0]} />
            {view.waiting.map((v, i) => (v > 0 ? <path key={i} d={piece([WAITING[0], WAITING[0] + Math.max(3, (v / mostWaiting) * (WAITING[1] - WAITING[0]))], at(i), at(i + 1) + 0.1)} fill={LATE} /> : null))}

            {PAIR_RINGS.map((ring, p) => (
              <g key={ring[0]}>
                <path d={piece(ring, at(0), at(count))} fill="#f1f5f9" />
                {reactors[p].map((d, i) => (d.status === 'clean'
                  ? <path key={i} d={piece(ring, at(i), at(i + 1) + 0.1)} fill="url(#cleaning)" />
                  : <path key={i} d={piece([ring[0], ring[0] + Math.max(1.5, (d.to / limit) * (ring[1] - ring[0]))], at(i), at(i + 1) + 0.1)} fill={d.status === 'prod' ? '#475569' : '#94a3b8'} />))}
                {reactors[p].map((d, i) => {
                  if (d.status !== 'clean' || reactors[p][i - 1]?.status === 'clean') return null;
                  let end = i;
                  while (reactors[p][end + 1]?.status === 'clean') end += 1;
                  const [x, y] = point((ring[0] + ring[1]) / 2, at((i + end + 1) / 2));
                  return <text key={`c${i}`} x={x} y={y} dy="0.35em" textAnchor="middle" fontSize={11} fontWeight={600} fill="#0f172a" stroke="#ffffff" strokeWidth={4} paintOrder="stroke">Cleaning {end - i + 1} d</text>;
                })}
                <text x={C} y={C - (ring[0] + ring[1]) / 2} dy="0.35em" textAnchor="middle" fontSize={10.5} fontWeight={600} fill="#334155" stroke="#ffffff" strokeWidth={3} paintOrder="stroke">{PAIRS[p]}</text>
              </g>
            ))}

            {draft.campaigns.slice(0, -1).map((c, i) => {
              const edge = at(starts[i] + c.days);
              const [x, y] = point(261, edge);
              const near = index === i || index === i + 1;
              return (
                <g key={`e${i}`} className="cursor-pointer" opacity={near ? 1 : 0}
                  onPointerDown={(event) => begin(event, 'edge', i, (e) => ({ draft: resizeCampaign(draft, i, Math.round(dayOf(e)) - starts[i]), index: i }))}>
                  <line {...line(RUNS[0], RUNS[1], edge)} stroke="transparent" strokeWidth={14} />
                  <circle cx={x} cy={y} r={7} fill="#ffffff" stroke="#0f172a" strokeWidth={2.5} />
                </g>
              );
            })}
            <defs>
              <pattern id="cleaning" width={7} height={7} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width={7} height={7} fill="#e2e8f0" /><rect width={2.5} height={7} fill="#94a3b8" />
              </pattern>
            </defs>
          </svg>

          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="pointer-events-auto flex aspect-square w-[37%] flex-col items-center justify-center rounded-full text-center">
              <span className="max-w-full truncate text-sm font-semibold text-slate-900 sm:text-lg">{dispOf(focus.group, grades)}</span>
              {run ? (
                <>
                  <span className="hidden text-[13px] leading-5 text-slate-600 sm:block">{runDates(plan!, draft, index!)}</span>
                  <span className="my-1 flex items-center gap-2 sm:my-2 sm:gap-3">
                    <button type="button" className="icon-btn h-8 w-8 rounded-full sm:h-10 sm:w-10" disabled={run.days <= lengthLimits(draft, index!).from} aria-label="One day shorter" onClick={() => resize(run.days - 1)}><Minus className="h-4 w-4" /></button>
                    <span className="min-w-10 text-xl font-semibold tabular-nums leading-7 text-slate-900 sm:text-3xl">{run.days}<span className="block text-xs font-normal leading-4 text-slate-600">{run.days === 1 ? 'day' : 'days'}</span></span>
                    <button type="button" className="icon-btn h-8 w-8 rounded-full sm:h-10 sm:w-10" disabled={run.days >= lengthLimits(draft, index!).to} aria-label="One day longer" onClick={() => resize(run.days + 1)}><Plus className="h-4 w-4" /></button>
                  </span>
                  <span className="hidden gap-1.5 sm:flex">
                    <button type="button" className="icon-btn" disabled={index === 0} aria-label="Move earlier" title="Move earlier" onClick={() => move(-1)}><ArrowLeft className="h-4 w-4" /></button>
                    <button type="button" className="icon-btn" disabled={index === draft.campaigns.length - 1} aria-label="Move later" title="Move later" onClick={() => move(1)}><ArrowRight className="h-4 w-4" /></button>
                    <button type="button" className="icon-btn" disabled={draft.campaigns.length < 2} aria-label="Remove the run" title="Remove the run" onClick={() => focus.change(removeCampaign(draft, index!), Math.max(0, starts[index!] - 1))}><Trash2 className="h-4 w-4" /></button>
                  </span>
                </>
              ) : <span className="text-xs text-slate-600">not made in this plan</span>}
              <span className="mt-1 hidden text-[13px] tabular-nums text-slate-600 sm:block">{view.onTime} of {view.orders.length} orders on time</span>
            </div>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap justify-center gap-x-5 gap-y-1 text-xs text-slate-600">
          <Key color={LATE}>{dispOf(focus.group, grades)} orders waiting</Key>
          <Key color="#475569">Reactor days used, full at {limit}</Key>
          <Key color="#94a3b8">Reactor on standby</Key>
        </div>
        <div className="mt-3 flex flex-wrap justify-center gap-1.5" role="group" aria-label="Product">
          {grades.map((g) => (
            <button key={g.id} type="button" aria-pressed={focus.group === g.id} onClick={() => focus.selectGroup(g.id)}
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[13px] font-medium ${focus.group === g.id ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 text-slate-800 hover:border-slate-400'}`}>
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: gradeColor(g.id) }} aria-hidden="true" />{g.disp}
            </button>
          ))}
        </div>
      </section>
      <RunPanel session={session} focus={focus} />
      <span className="sr-only" aria-live="polite">{held ? 'Moving' : ''}</span>
    </div>
  );
}

function line(from: number, to: number, degrees: number) {
  const [x1, y1] = point(from, degrees);
  const [x2, y2] = point(to, degrees);
  return { x1, y1, x2, y2 };
}
