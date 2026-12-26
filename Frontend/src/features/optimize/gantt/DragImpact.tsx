import { AlertTriangle } from 'lucide-react';

import { Delta } from '@/components/ui/Delta';
import { FIGURES, compareFigure, figuresOf } from '@/features/plans/figures';
import type { Economics } from '@/features/prices/api';
import { formatShortDay, plural } from '@/lib/format';

import { dispOf } from '../grades';
import { campaignStarts, type Draft } from '../manualPlan';
import type { GradeMeta, OptimizeResult } from '../types';
import { pairStatus, runsOf } from './timeline';
import type { Drag } from './useGanttDrag';

const MOST_FIGURES = 4;

/** Beside the pointer while a campaign or cleaning is dragged: what it becomes, and what that changes. */
export function DragImpact({ drag, draft, result, before, start, economics, grades }: {
  drag: Drag;
  draft: Draft;
  result: OptimizeResult;
  /** the plan the figures are compared with */
  before: OptimizeResult | null;
  /** the plan when the drag began: rules broken since then come first */
  start: OptimizeResult;
  economics: Economics | null;
  grades: GradeMeta[];
}) {
  const day = (i: number) => formatShortDay(result.days[Math.max(0, Math.min(i, result.days.length - 1))].iso);
  let title: string;
  let note: string | null = null;
  if (drag.kind === 'clean') {
    const { pair, start: wanted } = draft.cleanings[drag.index];
    title = `${pair}: cleaning from ${day(wanted)}`;
    const placed = runsOf(pairStatus(result, pair)).filter((run) => run.value === 'clean').map((run) => run.from);
    const nearest = placed.sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted))[0];
    if (nearest === undefined) note = 'No cleaning is needed here';
    else if (nearest !== wanted) note = `The nearest days the rules allow start on ${day(nearest)}`;
  } else {
    const campaign = draft.campaigns[drag.index];
    const from = campaignStarts(draft)[drag.index];
    title = `${dispOf(campaign.grade, grades)}, ${plural(campaign.days, 'day')}: ${day(from)} to ${day(from + campaign.days - 1)}`;
  }

  const then = before && figuresOf(before, economics);
  const now = figuresOf(result, economics);
  const changed = then ? FIGURES.filter((f) => f.key !== 'conflicts' && ['better', 'worse'].includes(compareFigure(f, then, now)?.verdict ?? '')) : [];
  const known = new Set(start.checks.map((c) => c.text));
  const conflicts = result.checks.filter((c) => c.level === 'conflict').sort((a, b) => Number(known.has(a.text)) - Number(known.has(b.text)));

  return (
    <div className="min-w-52">
      <div className="font-semibold text-slate-900">{title}</div>
      {note && <div>{note}</div>}
      {then && !changed.length && !note && <div>No figure changes</div>}
      {then && changed.length > 0 && (
        <dl>
          {changed.slice(0, MOST_FIGURES).map((f) => (
            <div key={f.key} className="flex items-baseline justify-between gap-4">
              <dt>{f.label}</dt>
              <dd className="whitespace-nowrap font-medium text-slate-900">{f.format(now[f.key]!)} <Delta figure={f.key} before={then} after={now} className="align-[-2px]" /></dd>
            </div>
          ))}
        </dl>
      )}
      {conflicts.length > 0 && (
        <div className="mt-1 flex gap-1.5 border-t border-slate-200 pt-1 font-medium leading-4 text-rose-700">
          <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{conflicts[0].text}{conflicts.length > 1 ? `, and ${plural(conflicts.length - 1, 'more broken rule')}` : ''}</span>
        </div>
      )}
    </div>
  );
}
