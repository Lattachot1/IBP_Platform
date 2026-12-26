// The same question for everything that can change: what does one step do to the plan if nobody reacts? The steps are
// those of the ready-made scenarios, so that all pages show the same figures. Pure functions.

import { compareFigure, figureInfo, type PlanFigures, type Verdict } from '@/features/plans/figures';
import { AS_PLANNED, eventDay, type Scenario } from '@/features/scenarios/scenario';
import type { Supply } from '@/features/scenarios/supply';
import type { OptimizeResult } from '@/features/optimize/types';

import type { PartId } from './map';

export interface Step {
  /** "15% more" */
  label: string;
  scenario: Scenario;
}

export interface Factor {
  part: PartId;
  label: string;
  steps: Step[];
}

/** What can change, each with a step to try: up and down where both make sense. */
export function factorsOf(result: OptimizeResult, supply: Supply, today: string): Factor[] {
  const step = (label: string, changes: Partial<Scenario>): Step => ({ label, scenario: { ...AS_PLANNED, ...changes } });
  const cargo = supply.cargoes.find((c) => c.date >= today) ?? supply.cargoes[supply.cargoes.length - 1];
  const qc = result.planning?.qc_days ?? 0;
  return [
    { part: 'reactors', label: 'Plant stop', steps: [step('5 days', { stop: { start: eventDay(result, today), days: 5, pair: null } })] },
    ...(cargo ? [{ part: 'supply' as const, label: 'Next butadiene cargo', steps: [step('7 days late', { cargo: { number: cargo.number, days: 7 } })] }] : []),
    {
      part: 'qc', label: 'Quality control',
      steps: [step('2 days longer', { qcDays: qc + 2 }), ...(qc > 2 ? [step('2 days shorter', { qcDays: qc - 2 })] : [])],
    },
    { part: 'demand', label: 'Demand', steps: [step('15% more', { demandPct: 15 }), step('15% less', { demandPct: -15 })] },
    { part: 'price', label: 'Butadiene price', steps: [step('High', { price: 'high' }), step('Low', { price: 'low' })] },
  ];
}

export interface StepEffect extends Step {
  /** null until it is worked out */
  difference: number | null;
  verdict: Verdict;
}
export interface FactorEffect extends Omit<Factor, 'steps'> {
  steps: StepEffect[];
  /** the larger of its effects */
  most: number;
}

/** The factors by what they do to one figure, the strongest first. `after` gives the figures of a step, null until known. */
export function rankFactors(factors: Factor[], figure: keyof PlanFigures, before: PlanFigures, after: (scenario: Scenario) => PlanFigures | null): FactorEffect[] {
  return factors.map((factor) => {
    const steps = factor.steps.map((step): StepEffect => {
      const figures = after(step.scenario);
      const change = figures && compareFigure(figureInfo(figure), before, figures);
      return { ...step, difference: change?.difference ?? null, verdict: change?.verdict ?? 'same' };
    });
    return { ...factor, steps, most: Math.max(...steps.map((s) => Math.abs(s.difference ?? 0))) };
  }).sort((a, b) => b.most - a.most);
}
