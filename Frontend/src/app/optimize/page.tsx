'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, FlaskConical, Printer, Save } from 'lucide-react';

import { PageShell } from '@/components/PageShell';
import { Tabs } from '@/components/ui/Tabs';
import { useLanes } from '@/features/logistics/useLanes';
import { DemandTab } from '@/features/optimize/details/DemandTab';
import { OrdersTab } from '@/features/optimize/details/OrdersTab';
import { DailyOutput, GroupRequirements } from '@/features/optimize/details/OutputTab';
import { RulesTab } from '@/features/optimize/details/RulesTab';
import { StockTab } from '@/features/optimize/details/StockTab';
import { CampaignInspector } from '@/features/optimize/gantt/CampaignInspector';
import { Gantt } from '@/features/optimize/gantt/Gantt';
import { ImpactDock } from '@/features/optimize/ImpactDock';
import { conflictDaysOf, sameCampaigns } from '@/features/optimize/manualPlan';
import { PlanInputs } from '@/features/optimize/PlanInputs';
import { usePlanSession } from '@/features/optimize/PlanSession';
import { PlanTiles } from '@/features/optimize/PlanTiles';
import { useCurrentPlan } from '@/features/plans/CurrentPlan';
import { figuresOf } from '@/features/plans/figures';
import { SavePlanDialog } from '@/features/plans/SavePlanDialog';
import { SavedPlansMenu } from '@/features/plans/SavedPlansMenu';
import { useEconomics } from '@/features/prices/useEconomics';
import { addDays } from '@/lib/dates';
import { formatDay, formatMonth } from '@/lib/format';

import './optimize.css';

/** The newest design of this page, to try on the same plan; it leads on to the earlier ones. */
const LAB = '/optimize/lab/FC8';

type DetailTab = 'orders' | 'stock' | 'demand' | 'output' | 'rules';

/** Is the focus in a field where Ctrl+Z means something else? */
const isTyping = (target: EventTarget | null) => target instanceof HTMLElement && target.matches('input, textarea, select');

export default function PlanPage() {
  const session = usePlanSession();
  const { plan, origin, edited, unsaved, editor, grades, productNames, solving, previous } = session;
  const { current } = useCurrentPlan();
  const { data: economics } = useEconomics();
  const { byShipTo } = useLanes();
  const [selected, setSelected] = useState<number | null>(null);
  const [inputsOpen, setInputsOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<DetailTab>('orders');
  const { jump } = editor;

  useEffect(() => setSelected(null), [origin]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || isTyping(event.target)) return;
      const key = event.key.toLowerCase();
      if (key !== 'z' && key !== 'y') return;
      event.preventDefault();
      jump(key === 'y' || event.shiftKey ? 'redo' : 'undo');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [jump]);

  const first = !origin && current.status === 'none';
  const result = plan?.result;
  const period = result && `${formatDay(result.start_date)} to ${formatDay(addDays(result.start_date, result.horizon_days - 1))}`;
  const suggestedName = result ? `Plan ${formatMonth(result.start_date)} to ${formatMonth(addDays(result.start_date, result.horizon_days - 1))}` : '';
  const figures = result && figuresOf(result, null);
  const justMade = !!origin && !origin.saved && !edited;
  const stoppedEarly = justMade && result?.kpis.status === 'Feasible (time limit)';
  const nothingBetter = justMade && !stoppedEarly && !!previous && !!plan && sameCampaigns(previous.step.draft, plan.draft);

  return (
    <PageShell
      title="Production plan"
      description={result ? (
        <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-medium text-slate-900">{origin?.saved?.name ?? 'New plan'}</span>
          <span>{period}</span>
          {edited ? <span className="chip bg-amber-100 text-amber-900">Changed, not saved</span>
            : !origin?.saved ? <span className="chip bg-amber-100 text-amber-900">Not saved</span>
              : origin.saved.plan_id === (current.status === 'ready' ? current.plan.plan_id : null) ? <span className="chip bg-ube-600 text-white">Current plan</span>
                : <span className="chip bg-slate-200 text-slate-800">Not the current plan</span>}
        </span>
      ) : 'Which grade runs when, and what that means for the orders.'}
      actions={(
        <>
          {previous && !solving && (
            <button type="button" className="btn" onClick={session.backToPrevious}><ArrowLeft className="h-4 w-4" aria-hidden="true" />Back to the plan before</button>
          )}
          <Link href={LAB} className="btn" title="Try the new design of this page"><FlaskConical className="h-4 w-4" aria-hidden="true" />Production plan lab</Link>
          <SavedPlansMenu openId={origin?.saved?.plan_id ?? null} unsaved={unsaved} onOpen={session.openSaved} />
          {plan && <button type="button" className="btn" onClick={() => window.print()} aria-label="Print" title="Print"><Printer className="h-4 w-4" aria-hidden="true" /></button>}
          {plan && (
            <button type="button" className={`btn ${unsaved ? 'btn-primary' : ''}`} disabled={!unsaved || plan.checking} onClick={() => setSaving(true)}>
              <Save className="h-4 w-4" aria-hidden="true" />Save plan
            </button>
          )}
        </>
      )}
      usesPlanningData
    >
      <div className="space-y-4">
        {current.status === 'offline' && !plan && (
          <p role="alert" className="card px-5 py-4 text-sm text-rose-700">The plan could not be loaded: {current.error}</p>
        )}
        {current.status === 'broken' && !plan && (
          <p role="alert" className="card px-5 py-4 text-sm text-rose-700">The current plan cannot be opened: {current.problem}. Make a new one below.</p>
        )}
        {first && (
          <p className="card px-5 py-4 text-sm text-slate-700">
            There is no plan yet. Check the inputs below, then make the first one: it takes up to {session.form.timeLimitS} seconds. Save it, and every other page works from it.
          </p>
        )}

        {(plan || first || current.status === 'broken') && <PlanInputs session={session} open={inputsOpen || (!plan && !solving)} onToggle={() => setInputsOpen(!inputsOpen)} />}

        {result?.mode === 'sample' && (
          <p role="note" className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
            The solver is not installed on the backend, so this is an example plan with made-up quantities. Install it with <code>pip install -r requirements.txt</code>.
          </p>
        )}
        {stoppedEarly && (
          <p role="note" className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
            The search ended at its limit of {origin!.request.time_limit_s} seconds, so a better plan may exist. Allow a longer search in the plan inputs, or plan fewer months.
          </p>
        )}
        {nothingBetter && (
          <p role="note" className="card px-5 py-3 text-sm text-slate-700">
            The search came back to the schedule you had: there is no better one for these inputs.
          </p>
        )}

        {plan && result && (
          <>
            <PlanTiles session={session} economics={economics} />
            <section className="card" aria-label="Schedule">
              <CampaignInspector session={session} selected={selected} onSelect={setSelected} />
              <Gantt session={session} economics={economics} selected={selected} onSelect={setSelected} />
            </section>
            {result.planning && (
              <Tabs<DetailTab>
                label="Details of the plan"
                value={tab}
                onChange={setTab}
                tabs={[
                  { id: 'orders', label: 'Orders', count: figures!.late + figures!.notCovered, alert: true },
                  { id: 'stock', label: 'Stock' },
                  { id: 'demand', label: 'Forecast' },
                  { id: 'output', label: 'Output by day' },
                  { id: 'rules', label: 'Rules', count: figures!.conflicts || undefined, alert: true },
                ]}
              >
                {tab === 'orders' && <OrdersTab result={result} lanes={byShipTo} />}
                {tab === 'stock' && <StockTab planning={result.planning} grades={grades} />}
                {tab === 'demand' && <DemandTab planning={result.planning} grades={grades} />}
                {tab === 'output' && (
                  <div className="space-y-4">
                    <GroupRequirements result={result} grades={grades} />
                    <DailyOutput result={result} names={productNames} conflictDays={conflictDaysOf(result)} />
                  </div>
                )}
                {tab === 'rules' && <RulesTab result={result} />}
              </Tabs>
            )}
            <ImpactDock session={session} economics={economics} onSave={() => setSaving(true)} />
          </>
        )}
        {!plan && (current.status === 'loading' || current.status === 'ready') && <p className="card px-5 py-4 text-sm text-slate-600">Loading the plan</p>}
      </div>
      {saving && <SavePlanDialog suggestedName={suggestedName} conflicts={figures?.conflicts} onSave={session.save} onClose={() => setSaving(false)} />}
    </PageShell>
  );
}
