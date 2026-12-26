import type { ScenarioResult } from '../types';

// The four executive KPI cards
export function KpiCards({ currentResult }: { currentResult: ScenarioResult }) {
  const capacityUtilizationPct = currentResult.capacity_limit > 0
    ? Math.min(100, Math.round((currentResult.actual_produce / currentResult.capacity_limit) * 100))
    : 0;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      {/* Card 1: Demand Forecast */}
      <div className="card p-5">
        <div className="flex items-center justify-between text-slate-500 mb-2">
          <span className="text-xs font-medium text-slate-600">Demand</span>
        </div>
        <div className="flex items-baseline gap-2">
          <span className="text-2xl font-semibold text-slate-900">
            {currentResult.forecast_demand.toLocaleString()}
          </span>
          <span className="text-xs text-slate-500">units/mo</span>
        </div>
        <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
          <span className="text-slate-600">Range (±5%)</span>
          <span className="tabular-nums font-medium text-slate-800">
            {currentResult.lower_bound.toLocaleString()} – {currentResult.upper_bound.toLocaleString()}
          </span>
        </div>
      </div>

      {/* Card 2: Production Capacity */}
      <div className="card p-5">
        <div className="flex items-center justify-between text-slate-500 mb-2">
          <span className="text-xs font-medium text-slate-600">Output</span>
        </div>
        <div className="flex items-baseline gap-2">
          <span className="text-2xl font-semibold text-slate-900">
            {currentResult.actual_produce.toLocaleString()}
          </span>
          <span className="text-xs text-slate-500 tabular-nums">
            of {currentResult.capacity_limit.toLocaleString()} possible
          </span>
        </div>
        <div className="mt-3 pt-2.5 border-t border-slate-100">
          <div className="flex justify-between text-xs mb-1">
            <span className="text-slate-600">Capacity used</span>
            <span className="tabular-nums font-bold text-slate-800">{capacityUtilizationPct}%</span>
          </div>
          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                capacityUtilizationPct >= 100 ? 'bg-amber-500' : 'bg-ube-600'
              }`}
              style={{ width: `${capacityUtilizationPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Card 3: Service Level */}
      <div className="card p-5">
        <div className="flex items-center justify-between text-slate-500 mb-2">
          <span className="text-xs font-medium text-slate-600">Demand served</span>
        </div>
        <div className="flex items-baseline gap-2">
          <span
            className={`text-2xl font-semibold ${
              currentResult.service_level_pct >= 95
                ? 'text-emerald-600'
                : currentResult.service_level_pct >= 85
                ? 'text-amber-600'
                : 'text-rose-600'
            }`}
          >
            {currentResult.service_level_pct.toFixed(1)}%
          </span>
        </div>
        <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
          <span className="text-slate-600">Shortage</span>
          <span
            className={`tabular-nums font-bold px-2 py-0.5 rounded ${
              currentResult.shortage_qty > 0
                ? 'bg-rose-100 text-rose-700'
                : 'bg-emerald-100 text-emerald-700'
            }`}
          >
            {currentResult.shortage_qty > 0
              ? `${currentResult.shortage_qty.toLocaleString()} units`
              : 'None'}
          </span>
        </div>
      </div>

      {/* Card 4: Financial Translation */}
      <div className="card p-5">
        <div className="flex items-center justify-between text-slate-500 mb-2">
          <span className="text-xs font-medium text-slate-600">Revenue</span>
        </div>
        <div className="flex items-baseline gap-2">
          <span className="text-2xl font-semibold text-slate-900">
            {(currentResult.revenue_thb / 1000000).toFixed(2)}M
          </span>
          <span className="text-xs text-slate-500">THB</span>
        </div>
        <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
          <span className="text-slate-600">Output at the example unit price</span>
        </div>
      </div>
    </div>
  );
}
