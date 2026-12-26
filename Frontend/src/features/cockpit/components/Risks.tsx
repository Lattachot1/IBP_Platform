import { useId, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

import { VERSION } from '@/components/charts/theme';
import { figureInfo, figuresOf, type PlanFigures } from '@/features/plans/figures';
import { tellScenario } from '@/features/scenarios/effects';
import { AS_PLANNED, describe, sameScenario, type Preset, type Scenario } from '@/features/scenarios/scenario';
import type { ScenarioSession, WhatIf } from '@/features/scenarios/ScenarioSession';
import { formatRounded, formatUsd } from '@/lib/format';

const COLUMNS = 'md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)_16px]';

/** How much worse a figure gets, as a bar on the scale of the worst risk. */
function Loss({ label, value, most, text }: { label: string; value: number; most: number; text: string }) {
  const lost = Math.max(0, value);
  return (
    <span>
      <span className="mb-1 block text-xs text-slate-600 md:hidden">{label}</span>
      <span className="grid grid-cols-[minmax(0,1fr)_64px] items-center gap-3">
        <span className="h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden="true"><span className="block h-full rounded-full" style={{ width: `${(lost / most) * 100}%`, background: VERSION.kept }} /></span>
        <span className={`text-right text-[13px] tabular-nums ${text === 'none' ? 'text-slate-500' : 'font-medium text-slate-900'}`}>{text}</span>
      </span>
    </span>
  );
}

/** What could change and what it would cost if nobody reacts. The answer opens below the event that is picked. */
export function Risks({ session, presets, effects, answer }: { session: ScenarioSession; presets: Preset[]; effects: WhatIf[]; answer: ReactNode }) {
  const { base, economics, scenario, setScenario, kept, isActive, words } = session;
  const id = useId();
  const before = figuresOf(base!.result, economics);
  const loss = (figures: PlanFigures | null | undefined, key: 'onTime' | 'margin') => (figures && before[key] !== null && figures[key] !== null ? before[key]! - figures[key]! : 0);
  const rows = presets.map((preset, i) => ({
    id: preset.id as string, title: preset.title, detail: preset.detail, scenario: preset.scenario,
    chosen: isActive && sameScenario(preset.scenario, scenario), result: effects[i]?.result ?? null, figures: effects[i]?.figures ?? null,
  }));
  if (isActive && !rows.some((row) => row.chosen)) {
    // put together in the studio or on the globe
    rows.unshift({
      id: 'own', title: 'Your scenario', detail: describe(scenario, words!).join('; '), scenario, chosen: true,
      result: kept?.result ?? null, figures: kept ? figuresOf(kept.result, economics, session.money) : null,
    });
  }
  const most = (key: 'onTime' | 'margin') => Math.max(1, ...rows.map((row) => loss(row.figures, key)));
  const worst = { orders: most('onTime'), margin: most('margin') };
  const pick = (next: Scenario) => setScenario({ ...next, objective: scenario.objective });
  return (
    <section className="card overflow-hidden" aria-label="Risks">
      <div className="px-5 pb-3 pt-4">
        <h2 className="panel-title">What could change</h2>
        <p className="panel-note">What each event costs when the schedule stays as it is. Pick one to compare keeping the plan with making a new one.</p>
      </div>
      <div className={`hidden gap-8 border-y border-slate-200 bg-slate-50 px-5 py-2 text-xs font-medium text-slate-600 md:grid ${COLUMNS}`} aria-hidden="true">
        <span>Event</span><span>Fewer orders on time</span><span>Less margin</span><span />
      </div>
      <ul className="divide-y divide-slate-100 max-md:border-t max-md:border-slate-200">
        {rows.map((row) => {
          const orders = loss(row.figures, 'onTime');
          const margin = loss(row.figures, 'margin');
          return (
            <li key={row.id} className={row.chosen ? 'bg-ube-50/60' : ''}>
              <button
                type="button" aria-expanded={row.chosen} aria-controls={row.chosen ? `${id}-answer` : undefined}
                onClick={() => pick(row.chosen ? AS_PLANNED : row.scenario)}
                className={`grid w-full items-center gap-x-8 gap-y-2 px-5 py-3 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ube-600 ${COLUMNS} ${row.chosen ? '' : 'hover:bg-slate-50'}`}
              >
                <span className="min-w-0"><span className="block text-sm font-semibold text-slate-900">{row.title}</span><span className="block text-xs leading-5 text-slate-600">{row.detail}</span></span>
                {row.figures ? (
                  <>
                    <Loss label="Fewer orders on time" value={orders} most={worst.orders} text={orders >= 0.5 ? formatRounded(orders) : 'none'} />
                    <Loss label="Less margin" value={margin} most={worst.margin} text={before.margin === null ? '-' : margin >= figureInfo('margin').smallest ? formatUsd(margin) : 'none'} />
                  </>
                ) : <span className="text-[13px] text-slate-500 md:col-span-2">Working it out</span>}
                <ChevronDown className={`hidden h-4 w-4 text-slate-500 transition-transform md:block ${row.chosen ? 'rotate-180' : ''}`} aria-hidden="true" />
                {row.result && row.figures && <span className="sr-only">{tellScenario(row.scenario, { result: base!.result, figures: before }, { result: row.result, figures: row.figures }).text}</span>}
              </button>
              {row.chosen && <div id={`${id}-answer`} className="px-5 pb-5">{answer}</div>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
