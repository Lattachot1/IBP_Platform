'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { useCurrentPlan } from '@/features/plans/CurrentPlan';
import { openPlan as fetchPlan, savePlan, solvePlan, type SavedPlan } from '@/features/plans/api';
import { describeFailure, getJson } from '@/lib/apiClient';

import type { Step } from './editHistory';
import { GRADES } from './grades';
import { draftFromResult, type Draft } from './manualPlan';
import { BASE_FORM, buildRequest, defaultStartIso, formFromRequest, formKey, type PlanForm } from './planForm';
import type { Catalog, OptimizeResult, PlanRequest } from './types';
import { usePlanEditor } from './usePlanEditor';
import { usePlanningDemand } from './usePlanningDemand';

/** Where the plan on the page came from. */
export interface PlanOrigin {
  /** null for a plan the solver just made */
  saved: SavedPlan | null;
  request: PlanRequest;
}

/** Why the latest run produced no plan. */
export interface SolveProblem {
  status: 'infeasible' | 'unknown' | 'error';
  message: string;
  /** the inputs that failed: the message goes once they change */
  key: string;
}

/** Another version of the plan, to compare the figures with. */
export interface Reference {
  label: string;
  result: OptimizeResult;
}

function usePlanSessionState() {
  const { current, reload: reloadCurrent } = useCurrentPlan();
  const [active, setActive] = useState(false);
  const [origin, setOrigin] = useState<PlanOrigin | null>(null);
  const [form, setForm] = useState<PlanForm>(BASE_FORM);
  const [solving, setSolving] = useState<{ since: number; limitS: number } | null>(null);
  const [problem, setProblem] = useState<SolveProblem | null>(null);
  /** what a new solve replaced */
  const [previous, setPrevious] = useState<{ origin: PlanOrigin; step: Step } | null>(null);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  /** undefined until the stock report has been looked up */
  const [stockDate, setStockDate] = useState<string | null>();
  const filledIn = useRef(false);
  const editor = usePlanEditor();
  const demand = usePlanningDemand(form, setForm, active);
  const solveRun = useRef(0);
  const { state, edited, open: openStep } = editor;

  const show = useCallback((from: PlanOrigin, step: Step) => {
    setOrigin(from);
    openStep(from.request, step);
  }, [openStep]);

  const showSaved = useCallback((plan: SavedPlan, result: OptimizeResult) => {
    show({ saved: plan, request: plan.request }, { draft: plan.draft, result });
    setForm(formFromRequest(plan.request));
    setProblem(null);
    setPrevious(null);
  }, [show]);

  // The page opens with the current plan, and follows it as long as nothing was changed here.
  useEffect(() => {
    if (!active || current.status !== 'ready' || edited) return;
    if (origin && origin.saved?.plan_id !== current.plan.plan_id) return;
    if (origin && state?.steps[0].result === current.result) return;
    showSaved(current.plan, current.result);
  }, [active, current, edited, origin, state, showSaved]);

  useEffect(() => {
    if (!active) return;
    getJson<Catalog>('/api/v1/optimize/catalog').then(setCatalog).catch(() => setCatalog(null));
    getJson<{ snapshot_date?: string | null }>('/api/v1/stock')
      .then(({ snapshot_date }) => setStockDate(snapshot_date ?? null))
      .catch(() => setStockDate(null));
  }, [active]);

  // Without a saved plan the form starts from the day of the stock report, for orders and forecast.
  useEffect(() => {
    if (filledIn.current || origin || current.status !== 'none' || stockDate === undefined) return;
    filledIn.current = true;
    setForm({ ...BASE_FORM, startDate: defaultStartIso(stockDate), withForecast: true });
  }, [origin, current.status, stockDate]);

  async function solve(next: PlanForm = form) {
    const request = buildRequest(next);
    const run = ++solveRun.current;
    setForm(next);
    setProblem(null);
    setSolving({ since: Date.now(), limitS: request.time_limit_s });
    try {
      const result = await solvePlan(request, origin && state && { request: origin.request, draft: state.steps[state.at].draft });
      if (run !== solveRun.current) return;
      if (result.status !== 'feasible') {
        setProblem({ status: result.status === 'infeasible' ? 'infeasible' : 'unknown', message: result.message ?? result.kpis.status, key: formKey(next) });
        return;
      }
      if (origin && state) setPrevious({ origin, step: state.steps[state.at] });
      show({ saved: null, request }, { draft: draftFromResult(result), result });
    } catch (err) {
      if (run === solveRun.current) setProblem({ status: 'error', message: describeFailure(err), key: formKey(next) });
    } finally {
      if (run === solveRun.current) setSolving(null);
    }
  }

  function stopWaiting() {
    solveRun.current += 1;
    setSolving(null);
  }

  function backToPrevious() {
    if (!previous) return;
    show(previous.origin, previous.step);
    setForm(formFromRequest(previous.origin.request));
    setPrevious(null);
  }

  async function openSaved(id: number) {
    const { plan, result, problem: why } = await fetchPlan(id);
    if (!plan || !result) throw new Error(why ?? 'The plan could not be opened');
    showSaved(plan, result);
  }

  /** Save what is on screen; the page then works on the saved plan. */
  async function save(name: string, note: string, makeCurrent: boolean) {
    if (!origin || !state) return;
    const { draft, result } = state.steps[state.at];
    const saved = await savePlan({ name, note: note || undefined, request: origin.request, draft, current: makeCurrent });
    showSaved(saved, result);
    if (makeCurrent) await reloadCurrent();
  }

  /** figures on screen of a change still being dragged or checked */
  const trying = !!state && state.result !== state.steps[state.at].result;
  const reference: Reference | null = !state ? null
    : edited || trying ? { label: 'before your changes', result: state.steps[0].result }
      : previous && previous.step.result.start_date === state.result.start_date && previous.step.result.horizon_days === state.result.horizon_days
        ? { label: 'the plan before', result: previous.step.result }
        : null;

  const originForm = useMemo(() => (origin ? formKey(formFromRequest(origin.request)) : null), [origin]);
  const productNames = useMemo(() => {
    const names: Record<string, string> = {};
    catalog?.groups.forEach((g) => g.products.forEach((p) => { names[p.material_no] = p.description; }));
    state?.result.planning?.products.forEach((p) => { names[p.material_no] = p.description; });
    return names;
  }, [catalog, state?.result]);

  const inputsChanged = originForm !== null && originForm !== formKey(form);
  return {
    active,
    activate: useCallback(() => setActive(true), []),
    origin,
    /** the plan on screen: its schedule, figures and edits; null before the first plan */
    plan: state,
    edited,
    /** something on the page is lost when it is closed */
    unsaved: !!origin && (edited || !origin.saved),
    reference,
    editor,
    form,
    patch: (partial: Partial<PlanForm>) => setForm((prev) => ({ ...prev, ...partial })),
    /** the form asks for another plan than the one on screen */
    inputsChanged,
    demand,
    solving,
    solve,
    stopWaiting,
    problem: problem && problem.key === formKey(form) ? problem : null,
    previous,
    backToPrevious,
    openSaved,
    save,
    grades: catalog?.groups ?? state?.result.grades ?? GRADES,
    rules: catalog?.rules ?? null,
    productNames,
  };
}

export type PlanSession = ReturnType<typeof usePlanSessionState>;
export type { Draft };

const SessionContext = createContext<PlanSession | null>(null);
/** What the rest of the app needs to know, so it does not render with every edit. */
const ActivityContext = createContext({ solving: false, unsaved: false });

/** The plan being worked on. It lives above the pages: a running solve and unsaved edits survive a visit to another page. */
export function PlanSessionProvider({ children }: { children: ReactNode }) {
  const session = usePlanSessionState();
  const { unsaved } = session;
  const solving = !!session.solving;

  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  const activity = useMemo(() => ({ solving, unsaved }), [solving, unsaved]);
  return (
    <ActivityContext.Provider value={activity}>
      <SessionContext.Provider value={session}>{children}</SessionContext.Provider>
    </ActivityContext.Provider>
  );
}

export const usePlanActivity = () => useContext(ActivityContext);

/** The plan session; the page that asks for it starts it. */
export function usePlanSession(): PlanSession {
  const session = useContext(SessionContext);
  if (!session) throw new Error('usePlanSession needs a PlanSessionProvider');
  const { activate } = session;
  useEffect(activate, [activate]);
  return session;
}
