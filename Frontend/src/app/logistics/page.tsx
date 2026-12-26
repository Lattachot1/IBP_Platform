'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';

import { PageShell } from '@/components/PageShell';
import { DeliveriesTable } from '@/features/logistics/components/DeliveriesTable';
import { GlobeStage } from '@/features/logistics/components/GlobeStage';
import { DestinationTable, Impact } from '@/features/logistics/components/Impact';
import { useLogistics } from '@/features/logistics/useLogistics';
import { PlanGate } from '@/features/plans/PlanGate';
import { CargoLever } from '@/features/scenarios/components/levers/CargoLever';
import { OrdersLever } from '@/features/scenarios/components/levers/OrdersLever';
import { VoyageLever } from '@/features/scenarios/components/levers/VoyageLever';
import { AS_PLANNED, describe } from '@/features/scenarios/scenario';
import { useScenarioSession, type ScenarioSession } from '@/features/scenarios/ScenarioSession';

export default function LogisticsPage() {
  const session = useScenarioSession();
  return (
    <PageShell
      title="Logistics globe"
      description="Where the orders of the current plan are on any day, and what happens when a cargo, a ship or an order comes at another time."
      actions={session.base && (
        <button type="button" className="btn" disabled={!session.isActive} onClick={session.reset}><RotateCcw className="h-4 w-4" aria-hidden="true" />Back to the plan</button>
      )}
      usesPlanningData
    >
      <PlanGate>{session.base && session.words && session.kept && <Logistics session={session} />}</PlanGate>
    </PageShell>
  );
}

function Logistics({ session }: { session: ScenarioSession }) {
  const logistics = useLogistics(session);
  const { lanes, error, reload, before, after, describe: customer, countries } = logistics;
  const [selected, setSelected] = useState<string | null>(null);
  const stage = useRef<HTMLDivElement>(null);

  if (!lanes || !before || !after) {
    return error ? (
      <div role="alert" className="card flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-sm text-slate-700">
        Where the customers are is not known: {error}
        <button type="button" className="btn btn-sm" onClick={() => void reload()}>Try again</button>
      </div>
    ) : <p className="card px-5 py-4 text-sm text-slate-600">Loading the destinations</p>;
  }
  // questions of the Scenario studio that are part of this scenario, too
  const elsewhere = describe({ ...session.scenario, voyage: null, cargo: null, orderChanges: [], newOrders: [], price: AS_PLANNED.price }, session.words!);

  function choose(route: string | null) {
    setSelected(route);
    if (route) stage.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-[300px_minmax(0,1fr)] xl:items-start">
        <div className="card divide-y divide-slate-200 md:max-xl:grid md:max-xl:grid-cols-3 md:max-xl:divide-x md:max-xl:divide-y-0" role="group" aria-label="What comes at another time">
          <VoyageLever session={session} countries={countries} />
          <CargoLever session={session} withOrigin />
          <OrdersLever session={session} customer={customer} />
          {elsewhere.length > 0 && (
            <p className="px-5 py-4 text-[13px] leading-5 text-slate-700 md:max-xl:col-span-3">
              Also in this scenario: {elsewhere.join('; ')}. <Link href="/scenarios" className="link">Change it in the Scenario studio</Link>
            </p>
          )}
        </div>
        <div ref={stage} className="min-w-0 scroll-mt-16"><GlobeStage session={session} logistics={logistics} selected={selected} onSelect={setSelected} /></div>
      </div>
      <section className="card overflow-hidden" aria-label="Impact">
        <Impact session={session} logistics={logistics} />
        <DestinationTable logistics={logistics} isActive={session.isActive} selected={selected} onSelect={choose} />
      </section>
      <DeliveriesTable result={session.base!.result} before={before} after={after} describe={customer} isActive={session.isActive} selected={selected} onSelect={setSelected} />
    </div>
  );
}
