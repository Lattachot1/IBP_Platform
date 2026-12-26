import { ChevronDown, Play, X } from 'lucide-react';

import { SolveProgress } from '@/features/plans/SolveProgress';
import { describeChanges } from '@/features/scenarios/scenario';
import { clamp, formatDay } from '@/lib/format';

import { DemandInputs } from './components/DemandInputs';
import { dispOf } from './grades';
import {
  BASE_FORM, MONTHS_MAX, MONTHS_MIN, OBJECTIVES, TIME_LIMIT_MAX, TIME_LIMIT_MIN, monthHorizonDays, planEndIso, planStartIso, type PlanForm,
} from './planForm';
import type { PlanSession } from './PlanSession';

/** Changes that usually make an impossible plan possible; each one plans again. */
function quickFixes(form: PlanForm, status: string): { label: string; next: PlanForm }[] {
  const fixes: { label: string; next: PlanForm }[] = [];
  if (status === 'error') return fixes;
  if (form.months > MONTHS_MIN) fixes.push({ label: `Plan ${form.months - 1} month${form.months === 2 ? '' : 's'}`, next: { ...form, months: form.months - 1 } });
  if (status === 'unknown' && form.timeLimitS < TIME_LIMIT_MAX) {
    const seconds = Math.min(TIME_LIMIT_MAX, form.timeLimitS + 60);
    fixes.push({ label: `Search for ${seconds} seconds`, next: { ...form, timeLimitS: seconds } });
  }
  if (status === 'infeasible' && form.holidays.some(Boolean)) fixes.push({ label: 'Without the holidays', next: { ...form, holidays: [] } });
  const { remainDays, rx12Age, rx34Age } = BASE_FORM;
  if (status === 'infeasible' && (form.remainDays !== remainDays || form.rx12Age !== rx12Age || form.rx34Age !== rx34Age)) {
    fixes.push({ label: 'With the example reactor ages', next: { ...form, remainDays, rx12Age, rx34Age } });
  }
  return fixes;
}

function NumberField({ id, label, value, min = 0, max, onChange }: {
  id: string; label: string; value: number; min?: number; max?: number; onChange: (value: number) => void;
}) {
  return (
    <div>
      <label htmlFor={id} className="field-label">{label}</label>
      <input
        id={id} type="number" min={min} max={max} className="field w-full" value={value}
        onChange={(e) => onChange(Number(e.target.value) || 0)}
        onBlur={() => onChange(clamp(value, min, max ?? 365))}
      />
    </div>
  );
}

/** What the plan is made for. One line while closed; the button makes a new plan. */
export function PlanInputs({ session, open, onToggle }: { session: PlanSession; open: boolean; onToggle: () => void }) {
  const { form, patch, demand, grades, solving, solve, stopWaiting, problem, inputsChanged, origin, edited } = session;
  const objective = OBJECTIVES.find((o) => o.id === form.objective) ?? OBJECTIVES[0];
  const blocked = demand.invalid || demand.forecastMissing || (form.withForecast && demand.loading);
  const summary = [
    `${formatDay(planStartIso(form))} to ${formatDay(planEndIso(form))}`,
    form.withForecast ? 'orders and forecast' : 'orders only',
    `starts on ${dispOf(form.initGrade, grades)}`,
    `RX1-2 at ${form.rx12Age} and RX3-4 at ${form.rx34Age} days since cleaning`,
  ].join(', ');

  return (
    <section className="card" aria-label="Plan inputs">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3">
        <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-w-[min(100%,18rem)] flex-1 items-start gap-2 rounded text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ube-600">
          <ChevronDown className={`mt-0.5 h-4 w-4 shrink-0 text-slate-500 transition-transform ${open ? '' : '-rotate-90'}`} aria-hidden="true" />
          <span className="min-w-0 text-sm">
            <span className="font-medium text-slate-900">Plan inputs</span>
            <span className="ml-2 text-slate-600">{summary}</span>
          </span>
        </button>
        {solving ? <SolveProgress since={solving.since} limitS={solving.limitS} onStop={stopWaiting} /> : (
          <div className="flex items-center gap-3">
            {demand.forecastMissing && demand.error ? <span className="text-sm text-rose-700">The forecast could not be loaded</span>
              : inputsChanged && <span className="text-sm text-amber-800">Changed since this plan was made</span>}
            <button type="button" className={`btn ${inputsChanged || !origin ? 'btn-primary' : ''}`} disabled={blocked} onClick={() => void solve()}>
              <Play className="h-3.5 w-3.5" aria-hidden="true" />{origin ? 'Make a new plan' : 'Make the plan'}
            </button>
          </div>
        )}
      </div>

      {form.changes && session.plan && (
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-slate-200 bg-ube-50 px-5 py-2.5 text-sm text-slate-800">
          <span>
            <span className="font-medium text-slate-900">Assumes: </span>
            {describeChanges(form.changes, {
              result: session.plan.result, groupName: (group) => dispOf(group, grades), productName: (material) => session.productNames[material] ?? material,
            }).join('; ')}
          </span>
          <button type="button" className="btn btn-sm" onClick={() => patch({ changes: null })}>Plan without it</button>
        </div>
      )}

      {problem && (
        <div role="alert" className="border-t border-amber-200 bg-amber-50 px-5 py-3 text-sm text-amber-900">
          <p className="font-medium">
            {problem.status === 'infeasible' ? 'No plan keeps every plant rule for these inputs'
              : problem.status === 'unknown' ? 'No plan was found in the time given'
                : 'The plan could not be made'}
          </p>
          <p className="mt-0.5">{problem.message}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {quickFixes(form, problem.status).map((fix) => (
              <button key={fix.label} type="button" className="btn btn-sm" onClick={() => void solve(fix.next)}>{fix.label}</button>
            ))}
          </div>
        </div>
      )}

      {open && (
        <div className="grid gap-x-8 gap-y-6 border-t border-slate-200 px-5 py-5 lg:grid-cols-[260px_260px_minmax(0,1fr)]">
          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">Period and goal</h3>
            <div className="grid grid-cols-[minmax(0,1fr)_84px] gap-3">
              <div>
                <label htmlFor="plan-start" className="field-label">First day</label>
                <input id="plan-start" type="date" className="field w-full" value={form.startDate} onChange={(e) => patch({ startDate: e.target.value })} />
              </div>
              <NumberField id="plan-months" label="Months" value={form.months} min={MONTHS_MIN} max={MONTHS_MAX} onChange={(months) => patch({ months })} />
            </div>
            <p className="text-xs leading-5 text-slate-600">
              Runs to {formatDay(planEndIso(form))}, {monthHorizonDays(planStartIso(form), clamp(form.months, MONTHS_MIN, MONTHS_MAX))} days.
            </p>
            <div>
              <label htmlFor="plan-goal" className="field-label">Goal</label>
              <select id="plan-goal" className="field w-full" value={form.objective} onChange={(e) => patch({ objective: e.target.value })}>
                {OBJECTIVES.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
              <p className="mt-1.5 text-xs leading-5 text-slate-600">A changeover day counts as much as {objective.penalty} t of demand.</p>
            </div>
            <NumberField id="plan-limit" label="Longest search, in seconds" value={form.timeLimitS} min={TIME_LIMIT_MIN} max={TIME_LIMIT_MAX} onChange={(timeLimitS) => patch({ timeLimitS })} />
          </div>

          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">Plant on the first day</h3>
            <div>
              <label htmlFor="plan-grade" className="field-label">Grade in production</label>
              <select id="plan-grade" className="field w-full" value={form.initGrade} onChange={(e) => patch({ initGrade: e.target.value })}>
                {grades.map((g) => <option key={g.id} value={g.id}>{g.disp}</option>)}
              </select>
            </div>
            <NumberField id="plan-remain" label="Days it still has to run" value={form.remainDays} onChange={(remainDays) => patch({ remainDays })} />
            <div className="grid grid-cols-2 gap-3">
              <NumberField id="plan-rx12" label="RX1-2, days since cleaning" value={form.rx12Age} onChange={(rx12Age) => patch({ rx12Age })} />
              <NumberField id="plan-rx34" label="RX3-4, days since cleaning" value={form.rx34Age} onChange={(rx34Age) => patch({ rx34Age })} />
            </div>
            <p className="text-xs leading-5 text-slate-600">
              The client files do not hold these figures. Enter the plant&apos;s own: they decide when a reactor is cleaned and when VCR can run.
            </p>
            <div>
              <div className="field-label">Company holidays</div>
              <div className="space-y-2">
                {form.holidays.map((day, i) => (
                  <div key={i} className="flex gap-2">
                    <input type="date" className="field min-w-0 flex-1" aria-label={`Holiday ${i + 1}`} value={day}
                      onChange={(e) => patch({ holidays: form.holidays.map((h, k) => (k === i ? e.target.value : h)) })} />
                    <button type="button" className="icon-btn h-auto" aria-label={`Remove holiday ${i + 1}`} onClick={() => patch({ holidays: form.holidays.filter((_, k) => k !== i) })}><X className="h-4 w-4" /></button>
                  </div>
                ))}
                <button type="button" className="btn btn-sm" onClick={() => patch({ holidays: [...form.holidays, ''] })}>Add a holiday</button>
              </div>
              <p className="mt-1.5 text-xs leading-5 text-slate-600">Grades never change on a weekend or holiday.</p>
            </div>
          </div>

          <div className="min-w-0">
            <h3 className="mb-4 text-sm font-semibold text-slate-900">Demand per product, in tons</h3>
            <DemandInputs form={form} demand={demand} grades={grades} disabled={!!solving} />
          </div>
        </div>
      )}
      {open && edited && (
        <p className="border-t border-slate-200 px-5 py-3 text-xs text-slate-600">A new plan replaces the one on screen with your changes; you can go back to it afterwards.</p>
      )}
    </section>
  );
}
