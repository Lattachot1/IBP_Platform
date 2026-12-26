'use client';

import { useMemo, useState } from 'react';
import { BookmarkPlus, RotateCcw, Save } from 'lucide-react';

import { PageShell } from '@/components/PageShell';
import { Popover } from '@/components/ui/Popover';
import { Segmented } from '@/components/ui/Segmented';
import { useLanes } from '@/features/logistics/useLanes';
import { draftFromResult } from '@/features/optimize/manualPlan';
import { savePlan } from '@/features/plans/api';
import { useCurrentPlan } from '@/features/plans/CurrentPlan';
import { OrderMoves } from '@/features/plans/OrderMoves';
import { PlanGate } from '@/features/plans/PlanGate';
import { SavePlanDialog } from '@/features/plans/SavePlanDialog';
import { MarginRange, ScheduleCompare, TankChart, WaitingChart } from '@/features/scenarios/components/Charts';
import { Comparison, versionsOf } from '@/features/scenarios/components/Comparison';
import { Headline } from '@/features/scenarios/components/Headline';
import { Levers } from '@/features/scenarios/components/Levers';
import { SavedScenarios } from '@/features/scenarios/components/SavedScenarios';
import { ScenarioCards } from '@/features/scenarios/components/ScenarioCards';
import { useSavedScenarios } from '@/features/scenarios/savedScenarios';
import { describe, presetsFor } from '@/features/scenarios/scenario';
import { useScenarioSession, useWhatIfs, type ScenarioSession } from '@/features/scenarios/ScenarioSession';
import { todayIso } from '@/lib/dates';

const ORDERS_SHOWN = 10;

export default function ScenariosPage() {
  const session = useScenarioSession();
  return (
    <PageShell
      title="Scenario studio"
      description="Change something and see at once what it does to the current plan, and what planning again would save."
      actions={session.base && (
        <button type="button" className="btn" disabled={!session.isActive} onClick={session.reset}><RotateCcw className="h-4 w-4" aria-hidden="true" />Back to the plan</button>
      )}
      usesPlanningData
    >
      <PlanGate>{session.base && session.words && session.kept && <Studio session={session} />}</PlanGate>
    </PageShell>
  );
}

function Studio({ session }: { session: ScenarioSession }) {
  const { base, supply, words, scenario, kept, fresh } = session;
  const { reload } = useCurrentPlan();
  const { describe: customer } = useLanes();
  const { saved, add, remove } = useSavedScenarios();
  const [saving, setSaving] = useState(false);
  const [against, setAgainst] = useState<'kept' | 'fresh'>('kept');

  const presets = useMemo(() => presetsFor(base!.result, supply!, todayIso(), words!.productName), [base, supply, words]);
  const effects = useWhatIfs(session, useMemo(() => presets.map((p) => p.scenario), [presets]));
  const versions = versionsOf(session);
  const name = describe(scenario, words!).join('; ');
  const shown = against === 'fresh' && fresh ? fresh.result : kept!.result;

  function keep(title: string) {
    const [current, ...others] = versions;
    const figures = (id: string) => others.find((v) => v.id === id)?.figures ?? null;
    add({ name: title, planId: base!.plan.plan_id, planName: base!.plan.name, scenario, current: current.figures, kept: figures('kept') ?? current.figures, fresh: figures('fresh') });
  }

  async function saveAsPlan(planName: string, note: string, makeCurrent: boolean) {
    await savePlan({ name: planName, note: note || undefined, request: fresh!.request, draft: draftFromResult(fresh!.result), current: makeCurrent });
    if (makeCurrent) {
      session.reset();
      await reload();
    }
  }

  return (
    <div className="space-y-4">
      <ScenarioCards session={session} presets={presets} effects={effects} />
      <div className="grid gap-4 xl:grid-cols-[340px_minmax(0,1fr)] xl:items-start">
        <Levers session={session} customer={customer} />
        <div className="min-w-0 space-y-4">
          <section className="card overflow-hidden" aria-label="Outcome">
            <Headline session={session} versions={versions} actions={session.isActive && (
              <div className="flex flex-wrap gap-2">
                <KeepScenario suggested={name} onKeep={keep} />
                {fresh && <button type="button" className="btn btn-primary" onClick={() => setSaving(true)}><Save className="h-4 w-4" aria-hidden="true" />Save the new plan</button>}
              </div>
            )} />
            <div className={kept!.pending ? 'opacity-60 transition-opacity' : ''}><Comparison session={session} versions={versions} /></div>
          </section>
          <ScheduleCompare versions={versions} grades={session.catalog?.groups ?? base!.result.grades} />
          <div className="grid gap-4 2xl:grid-cols-2 2xl:items-start">
            <WaitingChart versions={versions} />
            <TankChart session={session} />
            {session.economics && <MarginRange versions={versions} economics={session.economics} />}
          </div>
          {session.changesPlan && (
            <section className="card px-5 py-4" aria-label="Orders affected">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
                <h2 className="panel-title">Orders affected</h2>
                {fresh && (
                  <Segmented label="Compared with the current plan" value={against} onChange={setAgainst} options={[{ id: 'kept', label: 'Plan kept' }, { id: 'fresh', label: 'New plan' }]} />
                )}
              </div>
              <div className="table-scroll"><OrderMoves before={base!.result} after={shown} limit={ORDERS_SHOWN} /></div>
            </section>
          )}
        </div>
      </div>
      <SavedScenarios saved={saved} planId={base!.plan.plan_id} onOpen={(item) => { session.setScenario(item.scenario); window.scrollTo({ top: 0, behavior: 'smooth' }); }} onRemove={remove} />
      {saving && fresh && (
        <SavePlanDialog suggestedName={`${base!.plan.name}, ${name}`.slice(0, 100)} suggestedNote={name ? `Assumes: ${name}` : ''} onSave={saveAsPlan} onClose={() => setSaving(false)} />
      )}
    </div>
  );
}

/** Give the scenario a name and put it in the list below. */
function KeepScenario({ suggested, onKeep }: { suggested: string; onKeep: (name: string) => void }) {
  return (
    <Popover button={<><BookmarkPlus className="h-4 w-4" aria-hidden="true" />Keep to compare</>}>
      {(close) => (
        <form
          className="space-y-3 p-4"
          onSubmit={(event) => {
            event.preventDefault();
            onKeep(String(new FormData(event.currentTarget).get('name')).trim() || suggested);
            close();
          }}
        >
          <label className="block text-xs text-slate-600">Name<input name="name" className="field mt-1 w-full" defaultValue={suggested} maxLength={120} autoFocus /></label>
          <button type="submit" className="btn btn-primary btn-sm">Keep</button>
        </form>
      )}
    </Popover>
  );
}
