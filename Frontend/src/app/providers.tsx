'use client';

import type { ReactNode } from 'react';

import { DataStatusProvider } from '@/components/dataStatus';
import { PlanSessionProvider } from '@/features/optimize/PlanSession';
import { CurrentPlanProvider } from '@/features/plans/CurrentPlan';
import { ScenarioProvider } from '@/features/scenarios/ScenarioSession';

/** What every page shares: the state of the backend, the plan in use, the scenario tried out on it and the plan being worked on. */
export function Providers({ children }: { children: ReactNode }) {
  return (
    <DataStatusProvider>
      <CurrentPlanProvider>
        <ScenarioProvider>
          <PlanSessionProvider>{children}</PlanSessionProvider>
        </ScenarioProvider>
      </CurrentPlanProvider>
    </DataStatusProvider>
  );
}
