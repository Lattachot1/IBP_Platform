import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ArrowLeft, CalendarPlus, Printer, Redo2, Save, Undo2 } from 'lucide-react';

import { PageShell } from '@/components/PageShell';
import { Tabs } from '@/components/ui/Tabs';
import { useLanes } from '@/features/logistics/useLanes';
import { useCurrentPlan } from '@/features/plans/CurrentPlan';
import { figureInfo, figuresOf } from '@/features/plans/figures';
import { SavePlanDialog } from '@/features/plans/SavePlanDialog';
import { SavedPlansMenu } from '@/features/plans/SavedPlansMenu';
import type { Economics } from '@/features/prices/api';
import { useEconomics } from '@/features/prices/useEconomics';
import { plural, signed, signedUsd } from '@/lib/format';

import { DemandTab } from '../../details/DemandTab';
import { OrdersTab } from '../../details/OrdersTab';
import { DailyOutput, GroupRequirements } from '../../details/OutputTab';
import { RulesTab } from '../../details/RulesTab';
import { StockTab } from '../../details/StockTab';
import { conflictDaysOf, sameCampaigns } from '../../manualPlan';
import { PlanInputs } from '../../PlanInputs';
import type { PlanSession } from '../../PlanSession';
import { usePlanTitle, useUndoKeys } from '../LabFrame';
import type { Pick } from '../pick';
import { Calendar } from './Calendar';
import { List } from './List';
import { NoticeBar } from './NoticeBar';
import { PlanTop } from './PlanTop';
import { PrintSheet } from './PrintSheet';
import { QuickBar, useQuickBar } from './QuickBar';
import { Timeline } from './Timeline';
import { Toolbar, type View } from './Toolbar';
import { useDays } from './useDays';
import { useLengths } from './useLengths';
import { usePlanner } from './usePlanner';
import { Ways } from './Ways';

const VIEW_KEY = 'plan-view';
/** below this the calendar is the better start */
const NARROW = 768;

/** The view of the last visit; the first time, the one that fits the screen. */
function viewToStart(): View {
  const last = window.localStorage.getItem(VIEW_KEY);
  return last === 'calendar' || last === 'timeline' || last === 'list' ? last : window.innerWidth < NARROW ? 'calendar' : 'timeline';
}

function useView(): [View, (view: View) => void] {
  // the plan is only there in the browser, and so is the page around it
  const [view, setView] = useState(viewToStart);
  return [view, (next) => { setView(next); window.localStorage.setItem(VIEW_KEY, next); }];
}

type Detail = 'orders' | 'stock' | 'demand' | 'output' | 'rules';

/** Everything of the plan in tables, for whoever wants to look something up. */
function Details({ session }: { session: PlanSession }) {
  const { grades, productNames } = session;
  const { result } = session.plan!;
  const { byShipTo } = useLanes();
  const { planning } = result;
  const [tab, setTab] = useState<Detail>(planning ? 'orders' : 'rules');
  const figures = figuresOf(result, null);
  return (
    <Tabs<Detail>
      label="The plan in tables" value={tab} onChange={setTab}
      tabs={[
        ...(planning ? [
          { id: 'orders', label: 'All orders' }, { id: 'stock', label: 'Stock' },
          { id: 'demand', label: 'Forecast' }, { id: 'output', label: 'Output by day' },
        ] as const : []),
        { id: 'rules', label: 'Plant rules', count: figures.conflicts || undefined, alert: true },
      ]}
    >
      {tab === 'orders' && <OrdersTab result={result} lanes={byShipTo} />}
      {tab === 'stock' && <StockTab planning={planning!} grades={grades} />}
      {tab === 'demand' && <DemandTab planning={planning!} grades={grades} />}
      {tab === 'output' && (
        <div className="space-y-4">
          <GroupRequirements result={result} grades={grades} />
          <DailyOutput result={result} names={productNames} conflictDays={conflictDaysOf(result)} />
        </div>
      )}
      {tab === 'rules' && <RulesTab result={result} />}
    </Tabs>
  );
}

/** What the figures are compared with, and what the last of several changes did by itself. */
function LastChange({ session, economics }: { session: PlanSession; economics: Economics | null }) {
  const { origin } = session;
  const { at, steps } = session.plan!;
  if (at === 0) return null;
  const together = <span className="block">Figures: {plural(at, 'change')} against {origin?.saved?.name ?? 'the plan as it was made'}</span>;
  if (at === 1) return together;
  const [was, now] = [steps[at - 1], steps[at]].map((step) => figuresOf(step.result, economics));
  const orders = now.onTime - was.onTime;
  const late = Math.round(now.lateTons - was.lateTons);
  const margin = was.margin !== null && now.margin !== null ? now.margin - was.margin : 0;
  return (
    <>
      {together}
      The last one alone: {orders === 0 ? 'as many on time' : `${Math.abs(orders)} ${orders > 0 ? 'more' : 'fewer'} on time`}{late !== 0 && `, late ${signed(late)} t`}{Math.abs(margin) >= figureInfo('margin').smallest && `, margin ${signedUsd(margin)}`}
    </>
  );
}

/** The plan on screen, and everything that changes it. */
function Board({ session, pick, economics }: { session: PlanSession; pick: Pick; economics: Economics | null }) {
  const { edited, editor } = session;
  const { say } = pick;
  const { jump: editorJump } = editor;
  const plan = session.plan!;
  const [view, setView] = useView();
  const planner = usePlanner(session, pick);
  const days = useDays(session, pick, planner);
  const lengths = useLengths(session, pick, planner);
  const tools = { pick, planner, days, lengths };
  const quick = useQuickBar(tools);
  const jump = useCallback<typeof editor.jump>((type) => { say(null); editorJump(type); }, [say, editorJump]);
  useUndoKeys(session, jump);

  function undoAll() {
    const { at } = plan;
    editor.jump('reset');
    pick.say({ text: `${plural(at, 'change')} undone. This is the plan as it was opened.`, action: { label: at === 1 ? 'Bring it back' : 'Bring them back', run: () => editor.goTo(at) }, stays: true });
  }
  // the way back stays after everything was undone
  const undone = plan.at === 0 && plan.steps.length > 1;
  return (
    <>
      <PlanTop session={session} pick={pick} planner={planner} economics={economics}>
        <div className="max-xl:flex max-xl:flex-wrap max-xl:items-center max-xl:gap-x-3">
          <div className="flex items-center gap-1.5">
            <button type="button" className="btn" disabled={plan.at === 0} onClick={() => jump('undo')} title="Undo the last change (Ctrl+Z)"><Undo2 className="h-4 w-4" aria-hidden="true" />Undo</button>
            <button type="button" className="btn" disabled={plan.at === plan.steps.length - 1} onClick={() => jump('redo')} title="Redo (Ctrl+Y)"><Redo2 className="h-4 w-4" aria-hidden="true" />Redo</button>
            {undone
              ? <button type="button" className="btn" onClick={() => { say(null); editor.goTo(plan.steps.length - 1); }} title="All your changes again">Redo all</button>
              : <button type="button" className="btn" disabled={!edited} onClick={undoAll} title="Back to the plan as it was opened">Undo all</button>}
          </div>
          <p className="mt-1 min-h-4 text-xs leading-4 text-slate-700 xl:min-h-8" role="status"><LastChange session={session} economics={economics} /></p>
        </div>
      </PlanTop>
      <Toolbar session={session} pick={pick} view={view} onView={setView} />
      {view === 'timeline' ? <Timeline session={session} tools={tools} /> : view === 'calendar' ? <Calendar session={session} tools={tools} /> : <List session={session} tools={tools} />}
      <Details session={session} />
      {planner.asked && <Ways session={session} planner={planner} asked={planner.asked} />}
      {quick.shown && <QuickBar session={session} tools={tools} onClose={quick.close} />}
      <NoticeBar pick={pick} raised={quick.shown} />
    </>
  );
}

const Note = ({ children }: { children: ReactNode }) => <p role="note" className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">{children}</p>;

/** The production plan: one page with the plan as a time line, a calendar or a list. */
export function PlanPage({ session, focus: pick, back }: { session: PlanSession; focus: Pick; back: ReactNode }) {
  const { plan, origin, edited, unsaved, previous, solving } = session;
  const { current, name, period, suggestedName, chip } = usePlanTitle(session);
  const { data: economics } = useEconomics();
  const [inputs, setInputs] = useState(false);
  const [saving, setSaving] = useState(false);
  const first = !origin && current.status === 'none';
  const justMade = !!origin && !origin.saved && !edited;
  const stoppedEarly = justMade && plan?.result.kpis.status === 'Feasible (time limit)';
  const nothingBetter = justMade && !stoppedEarly && !!previous && !!plan && sameCampaigns(previous.step.draft, plan.draft);
  return (
    <PageShell
      title="Production plan"
      description={plan ? (
        <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-medium text-slate-900">{name}</span>
          <span className="text-slate-700">{period}</span>
          {chip && <span className={`chip ${chip.className}`}>{chip.text}</span>}
          {back}
        </span>
      ) : 'Which product runs when, and what that means for the orders.'}
      actions={(
        <>
          {previous && !solving && <button type="button" className="btn" onClick={session.backToPrevious}><ArrowLeft className="h-4 w-4" aria-hidden="true" />Back to the plan before</button>}
          <button type="button" className="btn" aria-expanded={inputs} onClick={() => setInputs(!inputs)}><CalendarPlus className="h-4 w-4" aria-hidden="true" />New plan</button>
          <SavedPlansMenu openId={origin?.saved?.plan_id ?? null} unsaved={unsaved} onOpen={session.openSaved} />
          {plan && <button type="button" className="btn" onClick={() => window.print()}><Printer className="h-4 w-4" aria-hidden="true" />Print</button>}
          {plan && <button type="button" className={`btn ${unsaved ? 'btn-primary' : ''}`} disabled={plan.checking} onClick={() => setSaving(true)}><Save className="h-4 w-4" aria-hidden="true" />{unsaved ? 'Save plan' : 'Save a copy'}</button>}
        </>
      )}
      usesPlanningData
    >
      <div className="space-y-4 print:hidden">
        {current.status === 'broken' && !plan && <p role="alert" className="card px-5 py-4 text-sm text-rose-700">The current plan cannot be opened: {current.problem}. Make a new one below.</p>}
        {first && <p className="card px-5 py-4 text-sm text-slate-700">There is no plan yet. Check the inputs below, then make the first one: it takes up to {session.form.timeLimitS} seconds. Save it, and every other page works from it.</p>}
        {(inputs || solving || first || session.problem || (current.status === 'broken' && !plan)) && <PlanInputs session={session} open={inputs || first || !plan} onToggle={() => setInputs(!inputs)} />}
        {plan?.result.mode === 'sample' && <Note>The solver is not installed on the backend, so this is an example plan with made-up quantities. Install it with <code>pip install -r requirements.txt</code>.</Note>}
        {stoppedEarly && <Note>The search ended at its limit of {origin!.request.time_limit_s} seconds, so a better plan may exist. Allow a longer search in the inputs of the plan, or plan fewer months.</Note>}
        {nothingBetter && <Note>The search came back to the plan you had: there is no better one for these inputs.</Note>}
        {plan ? <Board session={session} pick={pick} economics={economics} />
          : current.status !== 'broken' && !first && <p className="card px-5 py-4 text-sm text-slate-700">{current.status === 'offline' ? `The plan could not be loaded: ${current.error}` : 'Loading the plan'}</p>}
      </div>
      {plan && <PrintSheet session={session} economics={economics} />}
      {saving && plan && <SavePlanDialog suggestedName={suggestedName} conflicts={figuresOf(plan.result, null).conflicts} makeCurrent={current.status === 'ready' ? false : undefined} onSave={session.save} onClose={() => setSaving(false)} />}
    </PageShell>
  );
}
