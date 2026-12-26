'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';

import { VERSION } from '@/components/charts/theme';
import { PageShell } from '@/components/PageShell';
import { Segmented } from '@/components/ui/Segmented';
import { DecisionMap } from '@/features/decision-map/components/DecisionMap';
import { Factors } from '@/features/decision-map/components/Factors';
import { PartPanel } from '@/features/decision-map/components/PartPanel';
import { TonsFlow } from '@/features/decision-map/components/TonsFlow';
import { changedParts, partsOf, type PartId, type Picture, type Setting } from '@/features/decision-map/map';
import { countriesBySea, planDeliveries } from '@/features/logistics/deliveries';
import { countryName, useLanes } from '@/features/logistics/useLanes';
import { PlanGate } from '@/features/plans/PlanGate';
import { versionsOf } from '@/features/scenarios/components/Comparison';
import { Replan } from '@/features/scenarios/components/Replan';
import { tellScenario } from '@/features/scenarios/effects';
import { describe } from '@/features/scenarios/scenario';
import { useScenarioSession, useWantedPlan, type ScenarioSession } from '@/features/scenarios/ScenarioSession';
import { todayIso } from '@/lib/dates';

export default function DecisionMapPage() {
  const session = useScenarioSession();
  return (
    <PageShell
      title="Decision map"
      description="How the parts of the plan depend on each other, and how far a change in one of them travels."
      usesPlanningData
    >
      <PlanGate>{session.base && session.words && session.kept && <Board session={session} />}</PlanGate>
    </PageShell>
  );
}

function Board({ session }: { session: ScenarioSession }) {
  const { base, words, economics, supply, scenario, kept, fresh, isActive, changesPlan, money, reset } = session;
  const { lanes, describe: customer } = useLanes();
  const [selected, setSelected] = useState<PartId>('production');
  const [wanted, setWanted] = useWantedPlan(session);

  const versions = versionsOf(session);
  const version = versions.find((v) => v.id === wanted) ?? versions[0];
  const current = useMemo((): Picture => ({ result: base!.result, deliveries: lanes && planDeliveries(base!.result, lanes, countryName), money: 'base' }), [base, lanes]);
  const shown = useMemo((): Picture => (version.id === 'current' ? current : {
    result: version.result, deliveries: lanes && planDeliveries(version.result, lanes, countryName, scenario.voyage), money,
  }), [version.id, version.result, current, lanes, scenario.voyage, money]);
  const setting = useMemo((): Setting => ({ plan: base!.result, economics, supply, scenario, today: todayIso() }), [base, economics, supply, scenario]);
  const parts = useMemo(() => partsOf(current, shown, setting), [current, shown, setting]);
  const countries = useMemo(() => countriesBySea(current.deliveries ?? [], countryName), [current]);

  const title = describe(scenario, words!).join('; ');
  return (
    <div className="space-y-4">
      <div className="card flex min-h-[74px] flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-3">
        <div className="min-w-0 flex-1 basis-80" aria-live="polite">
          <h2 className="panel-title">{title || 'Nothing is changed'}</h2>
          <p className="mt-0.5 text-sm text-slate-600">
            {!isActive ? 'The map shows the current plan. Pick a part to see what stands behind it, and change it there.'
              : version.id === 'current' ? 'The current plan, without this change.'
                : `${version.id === 'fresh' ? 'With a new plan' : 'If the schedule stays as it is'}: ${tellScenario(scenario, versions[0], version, { nothing: 'no difference at the factory', limit: 4 }).text}`}
            {isActive && <> <Link href="/scenarios" className="link">Compare in the Scenario studio</Link></>}
          </p>
        </div>
        {isActive && (
          <div className="flex flex-wrap items-center gap-2">
            <Segmented label="Which plan" value={version.id} onChange={setWanted} options={versions.map((v) => ({ id: v.id, label: v.label }))} />
            {changesPlan && !fresh && <Replan session={session} note={false} />}
            <button type="button" className="btn" onClick={reset}><RotateCcw className="h-4 w-4" aria-hidden="true" />Back to the plan</button>
          </div>
        )}
      </div>
      <div className={kept!.pending ? 'opacity-70 transition-opacity' : ''}>
        <DecisionMap
          parts={parts} set={version.id === 'current' ? new Set() : changedParts(scenario)} selected={selected} onSelect={setSelected} color={VERSION[version.id]}
        >
          <PartPanel id={selected} session={session} shown={shown} setting={setting} countries={countries} customer={customer} onSelect={setSelected} />
        </DecisionMap>
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2 xl:items-start">
        <Factors session={session} />
        <TonsFlow result={shown.result} nameOf={words!.groupName} />
      </div>
    </div>
  );
}
