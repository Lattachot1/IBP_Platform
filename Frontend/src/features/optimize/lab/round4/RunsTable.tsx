import type { ReactNode } from 'react';
import { Pin } from 'lucide-react';

import { formatDay, formatRounded, formatShortDay, plural } from '@/lib/format';

import { campaignTons } from '../../gantt/timeline';
import { dispOf, gradeColor } from '../../grades';
import { campaignStarts, conflictDaysOf } from '../../manualPlan';
import type { PlanSession } from '../../PlanSession';
import { cleaningsOf } from '../facts';
import { reactorsOf } from '../reactors';
import { useFirstDay } from '../useChoices';
import type { Tools } from './drags';
import { ownOf } from './edits';

const NAME = 'inline-flex items-center gap-2 whitespace-nowrap font-medium text-slate-900';
const LINE = 'cursor-pointer hover:bg-slate-50';
const ON = 'cursor-pointer bg-ube-100 shadow-[inset_4px_0_0_#0052a3]';

/** Every run and every cleaning with its dates: the plan as a list. Without `tools` it is on paper. */
export function RunsTable({ session, tools }: { session: PlanSession; tools?: Tools }) {
  const { grades, origin, rules } = session;
  const { draft, result } = session.plan!;
  const firstDay = useFirstDay(session);
  const starts = campaignStarts(draft);
  const tons = campaignTons(draft, result);
  const broken = conflictDaysOf(result);
  const cleanings = cleaningsOf({ result, origin, rules });
  const pick = tools?.pick;
  const date = (day: number) => (pick ? formatShortDay : formatDay)(result.days[day].iso);
  const button = (on: boolean, children: ReactNode) => (pick
    ? <button type="button" aria-pressed={on} className={`${NAME} rounded hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ube-600`}>{children}</button>
    : <span className={NAME}>{children}</span>);
  return (
    <div className="grid min-w-0 gap-4 print:[&_td]:py-1 print:[&_th]:py-1">
      <section className="card table-scroll print:border-0 print:shadow-none" aria-label="Runs">
        <table className="data-table text-[13px] print:text-[9.5pt]">
          <thead><tr><th>Product</th><th>First day</th><th>Last day</th><th className="num">Days</th><th className="num">Tons</th><th>Reactors</th></tr></thead>
          <tbody>
            {draft.campaigns.map((run, i) => {
              const last = starts[i] + run.days - 1;
              const on = !!pick && pick.campaign === i && !pick.cleaning && !pick.overview;
              const breaks = Array.from({ length: run.days }, (_, d) => starts[i] + d).some((d) => broken.has(d));
              return (
                <tr key={i} className={`${last < firstDay ? 'text-slate-500' : ''} ${pick ? (on ? ON : LINE) : ''}`} onClick={pick && (() => pick.selectRun(i))}>
                  <td>
                    {button(on, <><span className="h-3 w-3 rounded-[3px]" style={{ background: gradeColor(run.grade) }} aria-hidden="true" />{dispOf(run.grade, grades)}</>)}
                    {tools && ownOf(tools.planner.ground, i).length > 0 && <span title="Set by you: later changes leave it alone"><Pin className="ml-1.5 inline h-3 w-3 text-ube-700" fill="currentColor" aria-label="Set by you" /></span>}
                    {pick && breaks && <span className="ml-2 text-xs font-medium text-rose-700">breaks a plant rule</span>}
                  </td>
                  <td className="whitespace-nowrap">{date(starts[i])}</td><td className="whitespace-nowrap">{date(last)}</td>
                  <td className="num">{run.days}</td><td className="num">{formatRounded(tons[i])}</td><td>{reactorsOf(result, starts[i], last)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
      <section className="card table-scroll print:border-0 print:shadow-none" aria-label="Cleanings">
        <table className="data-table text-[13px] print:text-[9.5pt]">
          <thead><tr><th>Cleaning</th><th>First day</th><th>Last day</th><th className="num">After</th></tr></thead>
          <tbody>
            {cleanings.map((c) => {
              const nth = cleanings.filter((other) => other.pair === c.pair).indexOf(c);
              const on = pick?.cleaning?.pair === c.pair && pick.cleaning.nth === nth;
              return (
                <tr key={`${c.pair}${c.from}`} className={pick ? (on ? ON : LINE) : undefined} onClick={pick && (() => pick.selectCleaning(c.pair, nth))}>
                  <td>{button(on, <>{pick && <span className="cleaning h-3 w-3 rounded-[3px]" aria-hidden="true" />}{c.pair}</>)}</td>
                  <td className="whitespace-nowrap">{date(c.from)}</td><td className="whitespace-nowrap">{date(c.to)}</td><td className="num whitespace-nowrap">{plural(c.after, 'day')} of work</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}
