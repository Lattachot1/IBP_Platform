'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Printer, Projector, RotateCcw } from 'lucide-react';

import { PageShell } from '@/components/PageShell';
import { Segmented } from '@/components/ui/Segmented';
import { BoardBrief } from '@/features/cockpit/components/BoardBrief';
import { Decisions } from '@/features/cockpit/components/Decisions';
import { FactoryStage } from '@/features/cockpit/components/FactoryStage';
import { OrdersDue } from '@/features/cockpit/components/OrdersDue';
import { Presenter, type Chapter } from '@/features/cockpit/components/Presenter';
import { Risks } from '@/features/cockpit/components/Risks';
import { SituationTiles } from '@/features/cockpit/components/SituationTiles';
import { useDecisionLog, type DecisionLog } from '@/features/cockpit/decisionLog';
import { headlineOf, issuesOf, type Issue } from '@/features/cockpit/issues';
import type { PlanFigures } from '@/features/plans/figures';
import { PlanGate } from '@/features/plans/PlanGate';
import { Comparison, versionsOf } from '@/features/scenarios/components/Comparison';
import { Answers } from '@/features/scenarios/components/Headline';
import { describe, presetsFor } from '@/features/scenarios/scenario';
import { useScenarioSession, useWantedPlan, useWhatIfs, type ScenarioSession } from '@/features/scenarios/ScenarioSession';
import { addDays, todayIso } from '@/lib/dates';
import { formatDay } from '@/lib/format';

const COMPARED: (keyof PlanFigures)[] = ['onTime', 'lateValue', 'production', 'margin'];

export default function CockpitPage() {
  const session = useScenarioSession();
  const [presenting, setPresenting] = useState(false);
  const { base, economics, words, kept } = session;
  const log = useDecisionLog(base?.plan.plan_id ?? null);
  const issues = useMemo(() => (base && words ? issuesOf(base.result, economics, words.groupName, todayIso()) : []), [base, economics, words]);
  const ready = base && words && kept;
  return (
    <>
      <div className="print:hidden">
        <PageShell
          title="Executive cockpit"
          description={base ? `${base.plan.name}, ${formatDay(base.result.start_date)} to ${formatDay(addDays(base.result.start_date, base.result.horizon_days - 1))}` : 'How the current plan stands, what could go wrong and what has to be decided.'}
          actions={base && (
            <>
              <button type="button" className="btn" onClick={() => window.print()}><Printer className="h-4 w-4" aria-hidden="true" />Board brief</button>
              <button type="button" className="btn btn-primary" onClick={() => setPresenting(true)}><Projector className="h-4 w-4" aria-hidden="true" />Present</button>
            </>
          )}
          usesPlanningData
        >
          <PlanGate>{ready && <Cockpit session={session} issues={issues} log={log} presenting={presenting} onClose={() => setPresenting(false)} />}</PlanGate>
        </PageShell>
      </div>
      {ready && <BoardBrief session={session} versions={versionsOf(session)} headline={headlineOf(base.result, economics, words.groupName)} issues={issues} log={log} />}
    </>
  );
}

function Cockpit({ session, issues, log, presenting, onClose }: {
  session: ScenarioSession;
  issues: Issue[];
  log: DecisionLog;
  presenting: boolean;
  onClose: () => void;
}) {
  const { base, supply, words, economics, scenario, isActive } = session;
  const presets = useMemo(() => presetsFor(base!.result, supply!, todayIso(), words!.productName), [base, supply, words]);
  const effects = useWhatIfs(session, useMemo(() => presets.map((p) => p.scenario), [presets]));
  const versions = versionsOf(session);

  const [wanted, setWanted] = useWantedPlan(session);
  const shown = versions.find((v) => v.id === wanted) ?? versions[0];
  const title = describe(scenario, words!).join('; ');

  const situation = (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4">
        <div className="min-w-0 flex-1">
          <p className="text-base font-medium leading-7 text-slate-900">{headlineOf(shown.result, economics, words!.groupName)}</p>
          {isActive && <p className="mt-1 text-sm text-slate-600">{shown.id === 'current' ? 'The current plan. Tried out' : shown.label}: {title}.</p>}
        </div>
        {isActive && (
          <div className="flex flex-wrap items-center gap-2">
            <Segmented label="Which plan" value={shown.id} onChange={setWanted} options={versions.map((v) => ({ id: v.id, label: v.label }))} />
            <button type="button" className="btn btn-sm" onClick={session.reset}><RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />Back to the plan</button>
          </div>
        )}
      </div>
      <SituationTiles session={session} version={shown} current={versions[0]} />
      <FactoryStage session={session} version={shown} />
    </div>
  );
  const answer = (
    <>
      <Answers session={session} versions={versions} />
      <div className="mt-3 overflow-hidden rounded-lg border border-slate-200 bg-white"><Comparison session={session} versions={versions} only={COMPARED} /></div>
      <p className="mt-3 text-[13px] text-slate-600">
        <Link href="/scenarios" className="link">Change the details</Link> in the Scenario studio, or see <Link href="/logistics" className="link">which customers wait</Link> on the globe.
      </p>
    </>
  );
  const chapters: Chapter[] = [
    { id: 'situation', title: 'Where we stand', content: situation },
    { id: 'orders', title: 'Which orders are late', content: <OrdersDue result={shown.result} nameOf={words!.groupName} /> },
    { id: 'risks', title: 'What could change', content: <Risks session={session} presets={presets} effects={effects} answer={answer} /> },
    { id: 'decisions', title: 'What to decide', content: <Decisions issues={issues} log={log} /> },
  ];

  if (presenting) return <Presenter title="Executive cockpit" chapters={chapters} onClose={onClose} />;
  return <div className="space-y-4">{chapters.map((chapter) => <div key={chapter.id}>{chapter.content}</div>)}</div>;
}
