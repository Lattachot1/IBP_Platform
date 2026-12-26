'use client';

import { PageShell } from '@/components/PageShell';
import { ConstraintBanner } from '@/features/simulation/components/ConstraintBanner';
import { KpiCards } from '@/features/simulation/components/KpiCards';
import { NotLiveNotice } from '@/features/simulation/components/NotLiveNotice';
import { PresetBar } from '@/features/simulation/components/PresetBar';
import { ScenarioHistoryTable } from '@/features/simulation/components/ScenarioHistoryTable';
import { SimulatorForm } from '@/features/simulation/components/SimulatorForm';
import { Toast } from '@/features/simulation/components/Toast';
import { useScenarioSimulator } from '@/features/simulation/useScenarioSimulator';

export default function SimulatorPage() {
  const sim = useScenarioSimulator();

  return (
    <PageShell
      title="What-if simulator"
      description="What a change in monthly demand does against a fixed capacity. The units, the capacity and the price are examples: nothing here is linked to the planning data."
      actions={<PresetBar onApplyPreset={sim.applyPreset} />}
    >
      {sim.toastMessage && <Toast toastMessage={sim.toastMessage} />}
      <div className="space-y-5">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <SimulatorForm
            scenarioName={sim.scenarioName}
            setScenarioName={sim.setScenarioName}
            baseDemand={sim.baseDemand}
            setBaseDemand={sim.setBaseDemand}
            demandChangePct={sim.demandChangePct}
            setDemandChangePct={sim.setDemandChangePct}
            createdBy={sim.createdBy}
            setCreatedBy={sim.setCreatedBy}
            isSimulating={sim.isSimulating}
            isSaving={sim.isSaving}
            resultLive={sim.resultLive}
            onRun={sim.handleRunSimulation}
            onSave={sim.handleSaveScenario}
          />
          <div className="space-y-5 lg:col-span-7">
            {!sim.resultLive && <NotLiveNotice backendOnline={sim.backendOnline} />}
            <ConstraintBanner currentResult={sim.currentResult} />
            <KpiCards currentResult={sim.currentResult} />
          </div>
        </div>
        <ScenarioHistoryTable
          storageMode={sim.storageMode}
          history={sim.history}
          historyError={sim.historyError}
          isLoadingHistory={sim.isLoadingHistory}
          onRefresh={sim.fetchScenarios}
          onLoad={sim.loadScenarioFromHistory}
        />
      </div>
    </PageShell>
  );
}
