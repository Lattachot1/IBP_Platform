'use client';

import { PageShell } from '@/components/PageShell';
import { fetchModels } from '@/features/forecast/api';
import { DemandForecastPanel } from '@/features/forecast/components/DemandForecastPanel';
import { ModelPerformancePanel } from '@/features/forecast/components/ModelPerformancePanel';
import { useLoad } from '@/lib/useLoad';

export default function ForecastPage() {
  const { data, error, reload } = useLoad(fetchModels);
  return (
    <PageShell
      title="Demand forecast"
      description="Tons per month for each product group, learned from the billing history, beside the orders and the forecast the plan is made with."
    >
      {error && !data && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-5 py-4 text-sm text-amber-900">
          <div>
            <h2 className="text-base font-semibold">No forecast yet</h2>
            <p className="mt-0.5">It needs the billing file in DemandModel/. Training on it takes about 15 minutes after the backend starts.</p>
            <p className="mt-0.5">{error}</p>
          </div>
          <button type="button" className="btn btn-sm" onClick={() => void reload()}>Try again</button>
        </div>
      )}
      {!data && !error && <p className="card px-5 py-4 text-sm text-slate-600">Loading the forecast</p>}
      {data && data.models.length > 0 && (
        <div className="space-y-4">
          <DemandForecastPanel models={data.models} />
          <ModelPerformancePanel report={data} />
        </div>
      )}
    </PageShell>
  );
}
