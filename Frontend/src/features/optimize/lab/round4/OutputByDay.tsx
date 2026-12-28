import { Fragment, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

import { formatMonth, formatRounded, formatShortDay } from '@/lib/format';

import { dispOf, gradeColor, gradeInk } from '../../grades';
import { conflictDaysOf } from '../../manualPlan';
import type { PlanSession } from '../../PlanSession';
import { useToday } from '../pick';
import { reactorsOf, twoProducts } from '../reactors';
import { dates } from '../words';

/** The least width of a day: three digits fit, and five weeks on a laptop. */
const DAY_W = 23;
const TOTAL_W = 50;

/** The name of a row stays in sight while the days go by under it. */
const NAME = 'sticky left-0 z-10 bg-white text-left font-normal';
const TOTAL = 'bg-white pr-2 text-right font-semibold text-slate-900 md:sticky md:left-[190px] md:z-10 border-r border-slate-200';

/** Neighbours with the same value as one piece: [value, how many]. */
function pieces<T>(values: T[]): [T, number][] {
  const out: [T, number][] = [];
  values.forEach((value) => {
    const last = out[out.length - 1];
    if (last && last[0] === value) last[1] += 1; else out.push([value, 1]);
  });
  return out;
}

/** What is made on each day, as blocks in the colors of the products. A product opens into its types. */
export function OutputByDay({ session }: { session: PlanSession }) {
  const { grades, productNames } = session;
  const { result } = session.plan!;
  const today = useToday(session);
  const [earlier, setEarlier] = useState(false);
  const [open, setOpen] = useState<string[]>([]);
  const broken = conflictDaysOf(result);
  const from = earlier ? 0 : today ?? 0;
  const days = result.days.slice(from).map((day, i) => ({ ...day, at: from + i }));

  const groupOf = Object.fromEntries((result.planning?.products ?? []).map((p) => [p.material_no, p.group]));
  const types: Record<string, string[]> = {};         // of each product, in the order they are made
  days.forEach((day) => day.products?.forEach(({ material_no: no }) => {
    const mine = (types[groupOf[no]] ??= []);
    if (!mine.includes(no)) mine.push(no);
  }));
  const rows = grades.map(({ id }) => ({
    id,
    tons: days.map((day) => day.parts.reduce((sum, p) => sum + (p.grade === id ? p.tons : 0), 0)),
    types: (types[id] ?? []).map((no) => ({ no, tons: days.map((day) => day.products?.find((p) => p.material_no === no)?.tons ?? 0) })),
  }));
  const sum = (tons: number[]) => tons.reduce((all, t) => all + t, 0);
  const every = days.map((_, i) => sum(rows.map((row) => row.tons[i])));
  const openable = rows.filter((row) => row.types.length).map((row) => row.id);
  const allOpen = openable.length > 0 && openable.every((id) => open.includes(id));

  const shade = (i: number) => (days[i].at === today ? 'bg-ube-50' : days[i].wknd ? 'bg-slate-50' : '');
  const cells = (tons: number[], name: string, style: React.CSSProperties, look: string) => tons.map((t, i) => (
    <td key={i} className={`border-b border-slate-100 p-0 ${shade(i)}`}>
      {t > 0 && <span className={`mx-px flex items-center justify-center rounded-[3px] ${look}`} style={style} title={`${formatShortDay(days[i].iso)}: ${formatRounded(t)} t of ${name}, on ${reactorsOf(result, days[i].at, days[i].at)}`}>{t < 0.5 ? '<1' : formatRounded(t)}</span>}
    </td>
  ));
  return (
    <section className="card" aria-label="Output by day">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 px-5 py-4">
        <div>
          <h2 className="panel-title">Output by day, tons</h2>
          <p className="panel-note">{dates(result, from, result.days.length - 1)}. A day with two colors changes from one product to the next. Click a product to see its types.</p>
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-[13px] font-medium">
          {!!today && <button type="button" className="link" onClick={() => setEarlier(!earlier)}>{earlier ? `Hide ${dates(result, 0, today - 1)}` : `Show ${dates(result, 0, today - 1)}`}</button>}
          {openable.length > 0 && <button type="button" className="link" onClick={() => setOpen(allOpen ? [] : grades.map(({ id }) => id))}>{allOpen ? 'Hide the types' : 'Show all types'}</button>}
        </div>
      </div>
      <div className="overflow-x-auto pb-2">
        <table className="w-full table-fixed border-separate border-spacing-0 text-[11px] tabular-nums text-slate-900 [--name:132px] md:[--name:190px]" style={{ minWidth: `calc(var(--name) + ${TOTAL_W + days.length * DAY_W}px)` }}>
          <colgroup><col style={{ width: 'var(--name)' }} /><col style={{ width: TOTAL_W }} />{days.map((day) => <col key={day.iso} />)}</colgroup>
          <thead>
            <tr>
              <td className={NAME} /><td className={TOTAL} />
              {pieces(days.map((day) => day.iso.slice(0, 7))).map(([month, count]) => <th key={month} scope="colgroup" colSpan={count} className="whitespace-nowrap pl-1 text-left text-xs font-semibold">{count > 2 && formatMonth(month)}</th>)}
            </tr>
            <tr>
              <th scope="col" className={`${NAME} border-b border-slate-200 py-1 pl-5 text-xs text-slate-600`}>Product</th>
              <th scope="col" className={`${TOTAL} border-b py-1 text-xs !font-normal !text-slate-600`}>Total</th>
              {days.map((day, i) => (
                <th key={day.iso} scope="col" aria-label={formatShortDay(day.iso)} title={day.note || undefined} className={`border-b border-slate-200 py-1 font-normal leading-[15px] ${shade(i)}`}>
                  <span className="block text-slate-600">{day.wd.slice(0, 2)}</span>
                  <span className={`mx-px block rounded ${day.at === today ? 'bg-ube-700 font-semibold text-white' : broken.has(day.at) ? 'font-semibold text-rose-700' : 'font-semibold'}`}>{Number(day.iso.slice(8))}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ id, tons, types: mine }) => {
              const name = dispOf(id, grades);
              const isOpen = open.includes(id) && mine.length > 0;
              const Arrow = isOpen ? ChevronDown : ChevronRight;
              return (
                <Fragment key={id}>
                  <tr className="h-8">
                    <th scope="row" className={`${NAME} border-b border-slate-100 pl-2 text-[13px]`}>
                      <button type="button" disabled={!mine.length} aria-expanded={isOpen} className="flex w-full items-center gap-1.5 rounded font-medium enabled:hover:underline" onClick={() => setOpen(isOpen ? open.filter((other) => other !== id) : [...open, id])}>
                        <Arrow className={`h-3.5 w-3.5 shrink-0 text-slate-500 ${mine.length ? '' : 'invisible'}`} aria-hidden="true" />
                        <span className="h-3 w-3 shrink-0 rounded-[3px]" style={{ background: gradeColor(id) }} aria-hidden="true" />{name}
                      </button>
                    </th>
                    <td className={`${TOTAL} border-b border-b-slate-100 text-xs`}>{formatRounded(sum(tons))}</td>
                    {cells(tons, name, { background: gradeColor(id), color: gradeInk(id) }, 'h-6 font-semibold')}
                  </tr>
                  {isOpen && mine.map(({ no, tons: part }) => (
                    <tr key={no} className="h-7">
                      <th scope="row" className={`${NAME} border-b border-slate-100 pl-[26px] pr-1 text-[11px] leading-[14px] text-slate-700`}>{productNames[no] ?? no}</th>
                      <td className={`${TOTAL} border-b border-b-slate-100 !font-normal`}>{formatRounded(sum(part))}</td>
                      {cells(part, productNames[no] ?? no, { background: `color-mix(in srgb, ${gradeColor(id)} 22%, white)` }, 'h-5')}
                    </tr>
                  ))}
                </Fragment>
              );
            })}
            <tr className="h-8 font-semibold">
              <th scope="row" className={`${NAME} border-t border-slate-300 pl-5 text-[13px] !font-semibold`}>All products</th>
              <td className={`${TOTAL} border-t border-t-slate-300 text-xs`}>{formatRounded(sum(every))}</td>
              {every.map((t, i) => <td key={i} title={twoProducts(result, grades, days[i].at) ?? undefined} className={`border-t border-slate-300 p-0 text-center ${shade(i)}`}>{formatRounded(t)}</td>)}
            </tr>
            <tr className="h-8">
              <th scope="row" className={`${NAME} pl-5 text-[13px]`}>Reactors</th>
              <td className={TOTAL} />
              {pieces(days.map((day) => reactorsOf(result, day.at, day.at))).map(([names, count], i) => (
                <td key={i} colSpan={count} className="p-0">
                  {names && <span className="mx-px flex h-6 items-center overflow-hidden whitespace-nowrap rounded-[3px] bg-slate-200 px-2" title={`Made on ${names}`}>{count > 1 && names.replace(' reactors', '')}</span>}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}
