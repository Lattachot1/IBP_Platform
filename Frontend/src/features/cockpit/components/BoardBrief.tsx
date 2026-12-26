import { CampaignStrip, StripAxis, stripNote } from '@/features/plans/CampaignStrip';
import { FIGURES, type PlanFigures } from '@/features/plans/figures';
import type { Version } from '@/features/scenarios/components/Comparison';
import { tellScenario } from '@/features/scenarios/effects';
import { describe } from '@/features/scenarios/scenario';
import type { ScenarioSession } from '@/features/scenarios/ScenarioSession';
import { addDays } from '@/lib/dates';
import { formatDay, formatRounded } from '@/lib/format';

import type { DecisionLog } from '../decisionLog';
import type { Issue } from '../issues';

const ROWS: (keyof PlanFigures)[] = ['onTime', 'lateTons', 'lateValue', 'production', 'forecastShort', 'changeovers', 'margin'];

/** The cockpit on paper: only the printer sees it. */
export function BoardBrief({ session, versions, headline, issues, log }: {
  session: ScenarioSession;
  versions: Version[];
  headline: string;
  issues: Issue[];
  log: DecisionLog;
}) {
  const { plan, result } = session.base!;
  const [current, ...others] = versions;
  const rows = FIGURES.filter((f) => ROWS.includes(f.key) && current.figures[f.key] !== null);
  const scenario = describe(session.scenario, session.words!).join('; ');
  return (
    <article className="hidden text-[11pt] leading-snug text-slate-900 print:block" aria-hidden="true">
      <header className="mb-4 border-b-2 border-ube-800 pb-3">
        <h1 className="text-[18pt] font-semibold">Production plan brief</h1>
        <p className="mt-1 text-slate-600">
          {plan.name}, {formatDay(result.start_date)} to {formatDay(addDays(result.start_date, result.horizon_days - 1))}.
          {result.planning?.snapshot_date && ` Stock of ${formatDay(result.planning.snapshot_date)}.`}
        </p>
      </header>
      <p className="mb-4 text-[12pt]">{headline}</p>

      <div className="mb-5 break-inside-avoid">
        <StripAxis result={result} />
        <CampaignStrip result={result} grades={session.catalog?.groups ?? result.grades} />
        <p className="mt-1 text-[9pt] text-slate-600">{stripNote([result])}</p>
      </div>

      <section className="mb-5 break-inside-avoid">
        <h2 className="mb-1.5 text-[13pt] font-semibold">Figures</h2>
        {others.length > 0 && <p className="mb-2">Compared with: {scenario}.</p>}
        <table className="w-full text-left">
          <thead><tr className="border-b border-slate-400">{['', ...versions.map((v) => v.label)].map((label, i) => <th key={label || i} className={`py-1 font-medium ${i ? 'text-right' : ''}`}>{label}</th>)}</tr></thead>
          <tbody>
            {rows.map((figure) => (
              <tr key={figure.key} className="border-b border-slate-200">
                <td className="py-1">{figure.label}</td>
                {versions.map((v) => <td key={v.id} className="py-1 text-right tabular-nums">{figure.format(v.figures[figure.key] ?? 0)}{figure.key === 'onTime' && ` of ${formatRounded(v.figures.orders)}`}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
        {others.map((v) => <p key={v.id} className="mt-1.5">{v.label}: {tellScenario(session.scenario, current, v, { nothing: 'as good as the current plan', limit: 4 }).text}</p>)}
      </section>

      <section>
        <h2 className="mb-1.5 text-[13pt] font-semibold">To decide</h2>
        <ul>
          {issues.map((issue) => {
            const { done, note } = log.about(issue.id);
            return (
              <li key={issue.id} className="grid break-inside-avoid grid-cols-[90px_1fr] gap-3 border-t border-slate-200 py-2">
                <span className="text-slate-600">{issue.owner}</span>
                <div>
                  <p><strong className="font-semibold">{issue.title}.</strong> {issue.detail}</p>
                  <p>{issue.decision}{done && <strong className="font-semibold"> Discussed.</strong>}</p>
                  {note && <p className="italic">Note: {note}</p>}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
      <p className="mt-4 border-t border-slate-300 pt-2 text-[9pt] text-slate-600">
        Prices are forecasts; the margin covers butadiene only, other costs are not in the client files.
        {session.scenario.cargo && ' Butadiene stock and deliveries are example values.'}
      </p>
    </article>
  );
}
