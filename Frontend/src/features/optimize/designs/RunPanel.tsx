import { formatRounded, formatShortDay, plural } from '@/lib/format';

import { dispOf } from '../grades';
import { campaignTons } from '../gantt/timeline';
import { campaignStarts, type Draft } from '../manualPlan';
import type { PlanSession } from '../PlanSession';
import { ProductDetails } from './layers';
import { EffectNote, LengthChart, ProductBand, RunProduct } from './parts';
import type { Focus } from './useFocus';

/** "1 Jan to 3 Jan" of a run of `draft`, the draft that is drawn: during a drag it has other runs than the checked plan. */
export function runDates({ result }: Pick<NonNullable<PlanSession['plan']>, 'result'>, draft: Draft, index: number): string {
  const start = campaignStarts(draft)[index];
  const day = (i: number) => formatShortDay(result.days[Math.min(i, result.days.length - 1)].iso);
  return `${day(start)} to ${day(start + draft.campaigns[index].days - 1)}`;
}

/** Beside a picture of the plan: the charts of what is chosen in it, and what could be made instead. */
export function RunPanel({ session, focus }: { session: PlanSession; focus: Focus }) {
  const { draft, result } = session.plan!;
  const index = focus.campaign;
  const runs = draft.campaigns.filter((c) => c.grade === focus.group);
  return (
    <aside className="card min-w-0 overflow-hidden xl:sticky xl:top-4 xl:self-start" aria-label="The chosen run">
      <ProductBand session={session} group={focus.group}>
        {index === null ? (runs.length ? `${plural(runs.length, 'run')}, ${plural(runs.reduce((sum, r) => sum + r.days, 0), 'day')}` : 'Not made in this plan') : `${runDates(session.plan!, draft, index)}, ${formatRounded(campaignTons(draft, result)[index])} t`}
      </ProductBand>
      <div className="space-y-4 p-5">
        <ProductDetails session={session} focus={focus} mark={index === null ? null : { from: campaignStarts(draft)[index], days: draft.campaigns[index].days }} />
        {index !== null ? (
          <div className="space-y-4">
            <div>
              <h3 className="text-[13px] font-semibold text-slate-900">Orders on time with another length</h3>
              <LengthChart session={session} focus={focus} height={108} />
            </div>
            <div>
              <h3 className="mb-2 text-[13px] font-semibold text-slate-900">Make another product instead</h3>
              <RunProduct session={session} focus={focus} columns={3} />
              <EffectNote />
            </div>
          </div>
        ) : !runs.length && <p className="text-[13px] text-slate-600">Choose “Add a run” to make {dispOf(focus.group, session.grades)}.</p>}
      </div>
    </aside>
  );
}
