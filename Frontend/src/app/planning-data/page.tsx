'use client';

import { PlanningWorkspace } from '@/features/planning-data/PlanningWorkspace';
import { AppHeader } from '@/components/AppHeader';
import { useProductMaster } from '@/features/planning-data/usePlanningData';

export default function PlanningDataPage() {
  const master = useProductMaster();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-16">
      <AppHeader />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">Planning Data</h1>
      </div>
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        <PlanningWorkspace master={master} />
      </main>
    </div>
  );
}
