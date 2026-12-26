import { useMemo, useState } from 'react';

import { PUNCTUALITY } from '@/components/charts/theme';
import { VERDICT_TEXT } from '@/components/ui/Delta';
import { Segmented } from '@/components/ui/Segmented';
import { figureInfo, figuresOf, type PlanFigures } from '@/features/plans/figures';
import { AS_PLANNED, sameScenario, scenarioKey } from '@/features/scenarios/scenario';
import { useWhatIfs, type ScenarioSession } from '@/features/scenarios/ScenarioSession';
import { todayIso } from '@/lib/dates';

import { factorsOf, rankFactors, type StepEffect } from '../factors';

type Figure = 'onTime' | 'forecastShort' | 'margin';
const FIGURES: { id: Figure; label: string }[] = [
  { id: 'onTime', label: 'Orders on time' }, { id: 'forecastShort', label: 'Open forecast' }, { id: 'margin', label: 'Margin' },
];
const COLUMNS = 'grid grid-cols-[92px_minmax(0,1fr)_76px] items-center gap-x-3';

/** A bar to the left for worse, to the right for better. */
function Bar({ step, most }: { step: StepEffect; most: number }) {
  const share = most ? (Math.abs(step.difference ?? 0) / most) * 50 : 0;
  const worse = step.verdict === 'worse';
  return (
    <span className="relative block h-3" aria-hidden="true">
      <i className="absolute inset-y-[-5px] left-1/2 w-px bg-slate-300" />
      {share > 0 && (
        <i
          className={`absolute inset-y-0 ${worse ? 'right-1/2 rounded-l' : 'left-1/2 rounded-r'}`}
          style={{ width: `max(2px, ${share}%)`, background: worse ? PUNCTUALITY.late : PUNCTUALITY.onTime }}
        />
      )}
    </span>
  );
}

/** One step of everything that can change, by what it does to a figure when the schedule is kept. A click tries it. */
export function Factors({ session }: { session: ScenarioSession }) {
  const { base, supply, economics, scenario, setScenario, isActive } = session;
  const [figure, setFigure] = useState<Figure>('onTime');
  const today = todayIso();
  const factors = useMemo(() => factorsOf(base!.result, supply!, today), [base, supply, today]);
  const effects = useWhatIfs(session, useMemo(() => factors.flatMap((f) => f.steps.map((s) => s.scenario)), [factors]));
  const before = figuresOf(base!.result, economics);
  const known = new Map<string, PlanFigures | null>(effects.map((e) => [scenarioKey(e.scenario), e.figures]));
  const ranked = rankFactors(factors, figure, before, (s) => known.get(scenarioKey(s)) ?? null);
  const most = Math.max(0, ...ranked.map((f) => f.most));
  const { change } = figureInfo(figure);
  const noPrices = figure === 'margin' && !economics;

  return (
    <section className="card px-5 py-4" aria-label="What moves the plan most">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h2 className="panel-title">What moves the plan most</h2>
          <p className="panel-note">One step of each, with the schedule kept as it is. Pick a step to see it on the map.</p>
        </div>
        <Segmented<Figure> label="Figure" value={figure} onChange={setFigure} options={FIGURES} />
      </div>
      <div className="mt-4 flex justify-between text-xs text-slate-600 sm:ml-[132px]">
        <div className={`${COLUMNS} w-full`}><span /><span className="flex justify-between"><span>Worse</span><span>Better</span></span><span /></div>
      </div>
      <ul className="mt-1 divide-y divide-slate-100">
        {ranked.map((factor) => (
          <li key={factor.part} className="grid items-center gap-x-3 py-1 sm:grid-cols-[120px_minmax(0,1fr)]">
            <span className="text-[13px] font-medium text-slate-900 max-sm:px-1 max-sm:pt-1">{factor.label}</span>
            <span className="block">
              {factor.steps.map((step) => {
                const tried = isActive && sameScenario(scenario, step.scenario);
                const text = noPrices ? 'No prices' : step.difference === null ? '...' : step.verdict === 'same' ? 'no change' : change(step.difference);
                return (
                  <button
                    key={step.label} type="button" aria-pressed={tried} onClick={() => setScenario(tried ? AS_PLANNED : step.scenario)}
                    className={`${COLUMNS} w-full rounded-md px-1 py-1.5 text-left text-[13px] hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ube-600 ${tried ? 'bg-ube-50 ring-1 ring-ube-600' : ''}`}
                  >
                    <span className="text-slate-600"><span className="sr-only">{factor.label}: </span>{step.label}</span>
                    <Bar step={step} most={most} />
                    <span className={`text-right tabular-nums ${step.verdict === 'same' ? 'text-slate-500' : `font-medium ${VERDICT_TEXT[step.verdict]}`}`}>{text}</span>
                  </button>
                );
              })}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
