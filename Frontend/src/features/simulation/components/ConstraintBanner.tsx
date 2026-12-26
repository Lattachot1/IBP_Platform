import { AlertTriangle, CheckCircle2 } from 'lucide-react';

import type { ScenarioResult } from '../types';

// Feasible / bottleneck verdict of the current result
export function ConstraintBanner({ currentResult }: { currentResult: ScenarioResult }) {
  const isOverload = currentResult.forecast_demand > currentResult.capacity_limit;

  return (
    <div
      className={`rounded-xl border px-5 py-4 ${
        isOverload
          ? 'bg-rose-50 border-rose-200 text-rose-900'
          : 'bg-emerald-50 border-emerald-200 text-emerald-900'
      }`}
    >
      <div className="flex items-start gap-3.5">
        {isOverload ? (
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
        ) : (
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
        )}
        <div>
          <h2 className="text-base font-semibold">{isOverload ? 'Demand is above capacity' : 'Demand fits the capacity'}</h2>
          <p className="mt-0.5 text-sm">
            {isOverload
              ? `${currentResult.forecast_demand.toLocaleString()} units wanted and ${currentResult.capacity_limit.toLocaleString()} possible: ${currentResult.shortage_qty.toLocaleString()} units short, ${currentResult.service_level_pct.toFixed(1)}% of the demand is served.`
              : `${currentResult.forecast_demand.toLocaleString()} units wanted and ${currentResult.capacity_limit.toLocaleString()} possible: all of the demand is served.`}
          </p>
        </div>
      </div>
    </div>
  );
}
