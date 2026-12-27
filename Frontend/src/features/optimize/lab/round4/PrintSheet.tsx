import { CampaignStrip, StripAxis, stripNote } from '@/features/plans/CampaignStrip';
import { FIGURES, figuresOf, isLate } from '@/features/plans/figures';
import type { Economics } from '@/features/prices/api';
import { formatDay, formatRounded, plural } from '@/lib/format';

import type { PlanSession } from '../../PlanSession';
import { lateness, ruleLines } from '../words';
import { LABELS } from './PlanTop';
import { RunsTable } from './RunsTable';

/** The plan on paper: only the printer sees it. */
export function PrintSheet({ session, economics }: { session: PlanSession; economics: Economics | null }) {
  const { grades, rules, productNames } = session;
  const { result } = session.plan!;
  const figures = figuresOf(result, economics);
  const broken = ruleLines(result, rules, grades);
  const late = (result.planning?.orders ?? []).filter((o) => o.in_horizon && isLate(o)).sort((a, b) => a.due_date.localeCompare(b.due_date));
  return (
    <article className="hidden space-y-5 text-[10.5pt] leading-snug text-slate-900 print:block" aria-hidden="true">
      <p>
        <strong className="font-semibold">{formatRounded(figures.onTime)} of {formatRounded(figures.orders)} orders on time.</strong>{' '}
        {FIGURES.filter((f) => ['lateTons', 'production', 'forecastShort', 'changeovers', 'margin'].includes(f.key) && figures[f.key] !== null).map((f) => `${LABELS[f.key] ?? f.label}: ${f.format(figures[f.key]!)}`).join('. ')}.
        {result.planning?.snapshot_date && ` Stock of ${formatDay(result.planning.snapshot_date)}.`}
      </p>
      {broken.length > 0 && <div><h2 className="font-semibold">{plural(broken.length, 'plant rule')} broken</h2><ul className="list-disc pl-5">{broken.map((rule) => <li key={rule.text}>{rule.text}</li>)}</ul></div>}
      <div className="break-inside-avoid">
        <StripAxis result={result} />
        <CampaignStrip result={result} grades={grades} />
        <p className="mt-1 text-[9pt] text-slate-600">{stripNote([result])}</p>
      </div>
      <RunsTable session={session} />
      {late.length > 0 && (
        <section>
          <h2 className="mb-1 text-[12pt] font-semibold">Late orders</h2>
          <table className="w-full text-left text-[9.5pt]">
            <thead><tr className="border-b border-slate-400">{['Order', 'Product', 'Tons', 'Loads', 'Ready', ''].map((label, i) => <th key={i} className={`py-1 pr-3 font-medium ${label === 'Tons' ? 'text-right' : ''}`}>{label}</th>)}</tr></thead>
            <tbody>
              {late.map((o) => (
                <tr key={`${o.order_no}/${o.item_no}`} className="break-inside-avoid border-b border-slate-200">
                  <td className="py-0.5 pr-3">{o.order_no}</td><td className="pr-3">{productNames[o.material_no] ?? o.material_no}</td><td className="pr-3 text-right tabular-nums">{formatRounded(o.open_tons)}</td>
                  <td className="whitespace-nowrap pr-3">{formatDay(o.due_date)}</td><td className="whitespace-nowrap pr-3">{o.ready_date ? formatDay(o.ready_date) : 'after this plan'}</td><td>{lateness(o)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </article>
  );
}
