'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { countryName } from '@/features/logistics/useLanes';
import { dispOf } from '@/features/optimize/grades';
import type { Catalog, OptimizeResult, PlanRequest } from '@/features/optimize/types';
import { solvePlan } from '@/features/plans/api';
import { useCurrentPlan } from '@/features/plans/CurrentPlan';
import { figuresOf, type PlanFigures } from '@/features/plans/figures';
import { getEconomics } from '@/features/prices/api';
import { describeFailure, getJson } from '@/lib/apiClient';
import { useLoad } from '@/lib/useLoad';

import { scenarioEffects, type Effect } from './effects';
import { keptPlan } from './evaluate';
import {
  AS_PLANNED, changesOf, changesPlan, isActive, mergeChanges, moneyCase, scenarioKey, type Scenario, type ScenarioWords,
} from './scenario';
import { SUPPLY_DEFAULTS, supplyFor, type SupplyAssumptions } from './supply';

/** Wait until a slider rests before asking the planner. */
const SETTLE_MS = 120;
const SUPPLY_KEY = 'ibp.butadiene-supply';

/** A new plan for a scenario. */
export interface FreshPlan {
  request: PlanRequest;
  result: OptimizeResult;
}

function readAssumptions(): SupplyAssumptions {
  try {
    const kept = JSON.parse(window.localStorage.getItem(SUPPLY_KEY) ?? 'null') as Partial<SupplyAssumptions> | null;
    return { ...SUPPLY_DEFAULTS, ...kept };
  } catch {
    return SUPPLY_DEFAULTS;             // storage blocked or not readable
  }
}

function useScenarioState() {
  const { current } = useCurrentPlan();
  const base = current.status === 'ready' ? current : null;
  const [active, setActive] = useState(false);
  const [scenario, setScenario] = useState<Scenario>(AS_PLANNED);
  const [assumptions, setAssumptions] = useState(SUPPLY_DEFAULTS);
  const [answer, setAnswer] = useState<{ key: string; result: OptimizeResult | null; error: string | null }>({ key: '', result: null, error: null });
  const [freshPlans, setFreshPlans] = useState<Map<string, FreshPlan>>(new Map());
  const [solving, setSolving] = useState<{ key: string; since: number; limitS: number } | null>(null);
  const [problem, setProblem] = useState<{ key: string; message: string } | null>(null);
  const solveRun = useRef(0);

  useEffect(() => setAssumptions(readAssumptions()), []);

  const pricePct = scenario.price === 'changed' ? scenario.pricePct : 0;
  const { data: economics, error: pricesError } = useLoad(
    async () => (active ? getEconomics(pricePct) : null), `${active}|${pricePct}`);
  const { data: catalog } = useLoad(
    async () => (active ? getJson<Catalog>('/api/v1/optimize/catalog') : null), active);
  const perTon = catalog?.rules.butadiene_per_ton ?? economics?.butadiene_per_ton ?? 1;
  const money = economics?.cases[moneyCase(scenario)] ? moneyCase(scenario) : 'base';

  const supply = useMemo(() => (base ? supplyFor(base.result, perTon, assumptions) : null), [base, perTon, assumptions]);

  // ---- the current plan, kept as it is ----
  const changes = useMemo(() => changesOf(scenario, supply), [scenario, supply]);
  const changesKey = JSON.stringify(changes);
  useEffect(() => {
    if (!base || !changes) return undefined;
    let overtaken = false;
    const timer = setTimeout(() => {
      keptPlan(base.plan, base.result, changes)
        .then((result) => { if (!overtaken) setAnswer({ key: changesKey, result, error: null }); })
        .catch((err) => { if (!overtaken) setAnswer((prev) => ({ ...prev, key: changesKey, error: describeFailure(err) })); });
    }, SETTLE_MS);
    return () => {
      overtaken = true;
      clearTimeout(timer);
    };
  }, [base, changes, changesKey]);
  const kept = !base ? null : !changes
    ? { result: base.result, pending: false, error: null }
    : { result: answer.result ?? base.result, pending: answer.key !== changesKey, error: answer.key === changesKey ? answer.error : null };

  // ---- a new plan that knows the changes ----
  const request: PlanRequest | null = useMemo(() => base && {
    ...base.plan.request,
    objective: scenario.objective ?? base.plan.request.objective,
    changes: mergeChanges(base.plan.request.changes, changesOf(scenario, supply, { warned: true })),
  }, [base, scenario, supply]);
  const freshKey = JSON.stringify(request);
  useEffect(() => setFreshPlans(new Map()), [base]);

  async function replan() {
    if (!request) return;
    const run = ++solveRun.current;
    const key = freshKey;
    setProblem(null);
    setSolving({ key, since: Date.now(), limitS: request.time_limit_s });
    try {
      const result = await solvePlan(request, base!.plan);
      if (run !== solveRun.current) return;
      if (result.status === 'feasible') setFreshPlans((plans) => new Map(plans).set(key, { request, result }));
      else {
        setProblem({ key, message: result.status === 'infeasible'
          ? 'No schedule keeps every plant rule with these changes.'
          : `No schedule was found within ${request.time_limit_s} seconds.` });
      }
    } catch (err) {
      if (run === solveRun.current) setProblem({ key, message: describeFailure(err) });
    } finally {
      if (run === solveRun.current) setSolving(null);
    }
  }

  function stopWaiting() {
    solveRun.current += 1;
    setSolving(null);
  }

  function assume(next: SupplyAssumptions) {
    setAssumptions(next);
    try {
      window.localStorage.setItem(SUPPLY_KEY, JSON.stringify(next));
    } catch {
      // storage blocked: the assumptions last until the page is reloaded
    }
  }

  const words: ScenarioWords | null = useMemo(() => {
    if (!base) return null;
    const names = new Map<string, string>();
    catalog?.groups.forEach((group) => group.products.forEach((p) => names.set(p.material_no, p.description)));
    base.result.planning?.products.forEach((p) => names.set(p.material_no, p.description));
    const grades = catalog?.groups ?? base.result.grades;
    return { result: base.result, supply, groupName: (group) => dispOf(group, grades), productName: (material) => names.get(material) ?? material, countryName };
  }, [base, catalog, supply]);

  return {
    activate: useCallback(() => setActive(true), []),
    /** the current plan; null while there is none */
    base,
    scenario,
    /** replace the scenario */
    setScenario,
    /** change parts of it */
    change: useCallback((changed: Partial<Scenario>) => setScenario((prev) => ({ ...prev, ...changed })), []),
    reset: useCallback(() => setScenario((prev) => ({ ...AS_PLANNED, objective: prev.objective })), []),
    /** something differs from the current plan */
    isActive: isActive(scenario),
    /** something the schedule has to deal with; prices and voyages are not */
    changesPlan: changesPlan(scenario),
    kept,
    fresh: freshPlans.get(freshKey) ?? null,
    replan,
    stopWaiting,
    /** `mine`: for the scenario on screen, not for one that was tried before */
    solving: solving && { ...solving, mine: solving.key === freshKey },
    problem: problem?.key === freshKey ? problem.message : null,
    supply,
    assumptions,
    assume,
    economics,
    pricesError,
    money,
    catalog,
    perTon,
    words,
  };
}

export type ScenarioSession = ReturnType<typeof useScenarioState>;

const Context = createContext<ScenarioSession | null>(null);

/** One scenario for the whole app: what is tried out on one page shows on the others. */
export function ScenarioProvider({ children }: { children: ReactNode }) {
  return <Context.Provider value={useScenarioState()}>{children}</Context.Provider>;
}

/** A new plan for a scenario is being made. For the frame around the pages: it does not start the session. */
export const useScenarioSolving = () => !!useContext(Context)?.solving;

export function useScenarioSession(): ScenarioSession {
  const session = useContext(Context);
  if (!session) throw new Error('useScenarioSession needs a ScenarioProvider');
  const { activate } = session;
  useEffect(activate, [activate]);
  return session;
}

/** Which plan a page shows: the newest answer, until another one is picked. */
export function useWantedPlan({ fresh, isActive, scenario }: ScenarioSession) {
  const newest = fresh ? 'fresh' : isActive ? 'kept' : 'current';
  const [wanted, setWanted] = useState<'current' | 'kept' | 'fresh'>(newest);
  useEffect(() => setWanted(newest), [newest, scenario]);
  return [wanted, setWanted] as const;
}

/** What a scenario does to the current plan when the schedule is kept. */
export interface WhatIf {
  scenario: Scenario;
  /** null until it is worked out */
  result: OptimizeResult | null;
  figures: PlanFigures | null;
  /** first the orders the scenario is about, then the rest of the plan */
  effects: Effect[] | null;
}

/** The effects of several scenarios, worked out one after the other. */
export function useWhatIfs(session: ScenarioSession, scenarios: Scenario[]): WhatIf[] {
  const { base, supply, economics } = session;
  const [results, setResults] = useState<Map<string, OptimizeResult>>(new Map());
  const asked = scenarios.map((scenario) => ({ key: scenarioKey(scenario), changes: changesOf(scenario, supply) }));
  const askedKey = JSON.stringify(asked);
  const latest = useRef(asked);
  latest.current = asked;

  useEffect(() => setResults(new Map()), [base, supply]);
  useEffect(() => {
    if (!base) return undefined;
    let over = false;
    void (async () => {
      for (const { key, changes } of latest.current) {
        const result = await keptPlan(base.plan, base.result, changes).catch(() => null);
        if (over) return;
        if (result) setResults((prev) => new Map(prev).set(key, result));
      }
    })();
    return () => {
      over = true;
    };
  }, [base, askedKey]);

  return useMemo(() => {
    const before = base && { result: base.result, figures: figuresOf(base.result, economics) };
    return scenarios.map((scenario) => {
      const result = results.get(scenarioKey(scenario)) ?? null;
      const which = economics?.cases[moneyCase(scenario)] ? moneyCase(scenario) : 'base';
      const figures = result && figuresOf(result, economics, which);
      if (!before || !result || !figures) return { scenario, result, figures, effects: null };
      const { own, rest } = scenarioEffects(scenario, before, { result, figures });
      return { scenario, result, figures, effects: [...own, ...rest] };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- askedKey stands for the scenarios
  }, [base, economics, results, askedKey]);
}
