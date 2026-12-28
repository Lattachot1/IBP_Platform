import { formatRounded, formatShortDay, plural } from '@/lib/format';

import { reactorDays, type ReactorDay } from '../../designs/board';
import type { Axis, ShowHover } from '../../designs/charts';
import { dispOf, gradeColor, gradeInk } from '../../grades';
import { CLEAN_DAYS, PAIRS, campaignAt } from '../../manualPlan';
import type { PlanSession } from '../../PlanSession';
import { cleaningsOf } from '../facts';
import { useToday, type Pick } from '../pick';
import { bandsOf, reactorsOf } from '../reactors';
import { dates } from '../words';
import type { Carry } from './drags';
import type { Days } from './useDays';

const ROW_H = 58;
const FLOOR = ROW_H - 6;
/** what the pair makes, over the line with its days of work */
const BAND = { top: 4, height: 20 };
/** the line at its limit */
const CEILING = BAND.top + BAND.height + 6;
/** a letter of a name in a band */
const LETTER = 6.4;
/** px a number needs beside the line */
const TEXT_W = 26;

/** Days of work since the last cleaning, as a line that rises to the limit; the number of the day under the pointer stands on it. */
function Work({ days, dayW, limit, day, from }: { days: ReactorDay[]; dayW: number; limit: number; day: number | null; from: number }) {
  const y = (used: number) => FLOOR - (used / limit) * (FLOOR - CEILING);
  const width = days.length * dayW;
  const parts: { from: number; days: ReactorDay[] }[] = [];
  days.forEach((d, i) => {
    if (d.status === 'clean') return;
    const last = parts[parts.length - 1];
    if (last && last.from + last.days.length === i) last.days.push(d);
    else parts.push({ from: i, days: [d] });
  });
  const label = (x: number, used: number, text: string, anchor: 'end' | 'middle') => (
    <text x={x} y={y(used) < CEILING + 12 ? y(used) + 13 : y(used) - 4} textAnchor={anchor} fontSize={11.5} fontWeight={600} fill="#0f172a" stroke="#ffffff" strokeWidth={3} strokeLinejoin="round" paintOrder="stroke">{text}</text>
  );
  const at = day === null || days[day].status === 'clean' ? null : { x: (day + 0.5) * dayW, used: days[day].to };
  return (
    <svg width={width} height={ROW_H} className="pointer-events-none absolute top-0" style={{ left: -from * dayW }} aria-hidden="true">
      <line x1={0} x2={width} y1={y(limit)} y2={y(limit)} stroke="#94a3b8" strokeDasharray="5 4" />
      <line x1={0} x2={width} y1={FLOOR} y2={FLOOR} stroke="#cbd5e1" />
      {parts.map((part) => {
        const left = part.from * dayW;
        const right = (part.from + part.days.length) * dayW;
        const end = part.days[part.days.length - 1].to;
        const line = `M${left} ${y(part.days[0].from)}${part.days.map((d, i) => `L${((part.from + i + 1) * dayW).toFixed(1)} ${y(d.to).toFixed(1)}`).join('')}`;
        const room = right - Math.max(left, from * dayW);
        // the number under the pointer takes the place of the one at the end
        const covered = at !== null && Math.abs(at.x - (right - TEXT_W)) < TEXT_W * 2.4;
        return (
          <g key={part.from}>
            <path d={`${line}V${FLOOR}H${left}Z`} fill="#64748b" opacity={0.14} />
            <path d={line} fill="none" stroke="#475569" strokeWidth={2} strokeLinejoin="round" />
            {end > 0 && room > TEXT_W + 4 && !covered && label(right - 5, end, room > 130 ? `${plural(end, 'day')} of work` : `${end} d`, 'end')}
          </g>
        );
      })}
      {at && <><circle cx={at.x} cy={y(at.used)} r={3.5} fill="#ffffff" stroke="#0f172a" strokeWidth={2} />{label(Math.max(from * dayW + TEXT_W, Math.min(width - TEXT_W, at.x)), at.used, `${at.used} d`, 'middle')}</>}
    </svg>
  );
}

/** What each reactor pair makes, for how many days it has worked, and when it is cleaned. Every cleaning can be dragged to another day. */
export function ReactorRows({ session, pick, choice, carry: { take }, axis: { gutter, dayW, from = 0 }, day, aim, onHover, onLeave }: {
  session: PlanSession; pick: Pick; choice: Days; carry: Carry; axis: Axis;
  /** the day under the pointer */
  day: number | null;
  /** a first day that is looked at, for the cleaning on show */
  aim: number | null;
  onHover: ShowHover; onLeave: () => void;
}) {
  const { rules, origin, grades } = session;
  const { draft, result } = session.plan!;
  const today = useToday(session);
  const cleanings = cleaningsOf({ result, origin, rules });
  const limit = rules?.max_age_days ?? 60;
  const length = rules?.cleaning_days ?? CLEAN_DAYS;
  const count = result.days.length;
  const box = (first: number, last: number) => ({ left: (Math.max(first, from) - from) * dayW + 1, width: (last - Math.max(first, from) + 1) * dayW - 2 });
  const place = (first: number) => box(first, Math.min(count, first + length) - 1);
  const dayAt = (event: { clientX: number; currentTarget: Element }) => Math.max(0, Math.min(count - 1, from + Math.floor((event.clientX - event.currentTarget.getBoundingClientRect().left) / dayW)));
  const dayTip = (d: number, used: number) => (
    <>
      <div className="font-semibold text-slate-900">{formatShortDay(result.days[d].iso)}, on {reactorsOf(result, d, d)}</div>
      {result.days[d].parts.map((part, i) => <div key={part.grade}>{i > 0 && 'then '}{formatRounded(part.tons)} t of {dispOf(part.grade, grades)}</div>)}
      <div className="text-slate-700">{plural(used, 'day')} of work since the last cleaning, at most {limit}</div>
    </>
  );
  return (
    <div>
      {PAIRS.map((pair, p) => {
        const days = reactorDays(result, pair, (p ? origin?.request.initial.rx34_age : origin?.request.initial.rx12_age) ?? 0, length);
        const now = days[today ?? 0];
        const mine = cleanings.filter((c) => c.pair === pair);
        return (
          <div key={pair} className="relative flex border-t border-slate-200" style={{ height: ROW_H }}>
            <div className="sticky left-0 z-20 flex shrink-0 flex-col justify-center bg-white leading-4" style={{ width: gutter }}>
              <span className="text-xs font-semibold text-slate-900">{pair}</span>
              <span className="text-xs tabular-nums text-slate-700" title={`${today === null ? 'On the first day of the plan' : 'Today'}: ${now.status === 'clean' ? 'cleaning' : `${plural(now.to, 'day')} of work since the last cleaning, at most ${limit}`}`}>
                {now.status === 'clean' ? 'cleaning' : `${now.to} of ${limit}`}
              </span>
            </div>
            <div className="relative overflow-hidden" style={{ width: (count - from) * dayW }}>
              <Work days={days} dayW={dayW} limit={limit} day={day} from={from} />
              <div
                className="absolute inset-0"
                onPointerMove={(event) => { const d = dayAt(event); if (days[d].status === 'prod') onHover(event, dayTip(d, days[d].to)); else onLeave(); }}
                onPointerLeave={onLeave}
                onClick={(event) => { const d = dayAt(event); if (days[d].status === 'prod') pick.selectRun(campaignAt(draft, d)); }}
              >
                {bandsOf(result, pair).map(({ grade, from: first, to }) => {
                  if (to <= from) return null;
                  const [left, width] = [(Math.max(first, from) - from) * dayW, (to - Math.max(first, from)) * dayW];
                  const name = grade ? dispOf(grade, grades) : 'stands by';
                  const strong = pick.all || grade === pick.group;
                  return (
                    <span
                      key={first} role="img" aria-label={`${pair}: ${name}, ${dates(result, Math.floor(first), Math.ceil(to) - 1)}`}
                      className={`absolute flex items-center overflow-hidden whitespace-nowrap rounded-[3px] px-1 text-[11px] leading-none ${grade ? 'font-semibold' : 'text-slate-700'}`}
                      style={{ left: left + 0.75, width: width - 1.5, ...BAND, ...(grade ? { background: strong ? gradeColor(grade) : `color-mix(in srgb, ${gradeColor(grade)} 26%, white)`, color: strong ? gradeInk(grade) : '#0f172a' } : {}) }}
                    >
                      {width > name.length * LETTER + 9 && name}
                    </span>
                  );
                })}
              </div>
              {mine.map((c, nth) => {
                if (c.to < from) return null;
                const on = pick.cleaning?.pair === pair && pick.cleaning.nth === nth;
                const at = on ? choice.hand.at : null;
                const [held, moving] = [at !== null && !choice.hand.dropped, choice.hand.dropped && at !== null];
                const first = at ?? c.from;
                const { left, width } = first === c.from ? box(c.from, c.to) : place(first);
                const text = `Cleaning of ${pair}, ${dates(result, c.from, c.to)}, after ${plural(c.after, 'day')} of work`;
                return (
                  <div key={nth}>
                    {first !== c.from && <span className="absolute rounded-md border border-dashed border-slate-400" style={{ ...box(c.from, c.to), top: 5, bottom: 6 }} aria-hidden="true" />}
                    <div
                      role="button" tabIndex={0} aria-pressed={on} aria-label={text}
                      className={`cleaning-block flex items-center justify-center ${on ? 'is-on' : ''} ${held ? 'z-30 shadow-lg' : ''} ${moving ? 'animate-pulse' : ''}`}
                      style={{ left, width, top: 5, bottom: 6 }}
                      onPointerDown={(event) => take(event, { what: 'clean', pair, nth }, (_, dx) => c.from + Math.round(dx / dayW))}
                      onPointerMove={(event) => { if (choice.hand.at === null) onHover(event, <><div className="font-semibold text-slate-900">{text}</div><div className="text-slate-700">{c.from < (today ?? -1) + 1 ? 'It has started already' : 'Drag it to another day, or click it to see what each day does'}</div></>); }}
                      onPointerLeave={onLeave}
                      onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); pick.selectCleaning(pair, nth); } }}
                    >
                      {width >= 54 && <span className="pointer-events-none truncate rounded bg-white/90 px-1 text-xs font-semibold leading-4 text-slate-900">Cleaning</span>}
                    </div>
                    {on && !held && !moving && aim !== null && aim !== c.from && <span className="pointer-events-none absolute z-30 rounded-md border-2 border-dashed border-ube-600 bg-ube-100/60" style={{ ...place(aim), top: 5, bottom: 6 }} title={formatShortDay(result.days[aim].iso)} />}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
