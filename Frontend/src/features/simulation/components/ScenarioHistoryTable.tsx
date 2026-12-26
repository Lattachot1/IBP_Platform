import { RefreshCw } from 'lucide-react';

import type { ScenarioResult } from '../types';

interface ScenarioHistoryTableProps {
  storageMode: 'database' | 'memory' | null;
  history: ScenarioResult[];
  /** Set when the audit trail could not be loaded (shown instead of rows) */
  historyError: string | null;
  isLoadingHistory: boolean;
  onRefresh: () => void;
  onLoad: (scenario: ScenarioResult) => void;
}

// Audit trail & scenario comparison table
export function ScenarioHistoryTable({
  storageMode,
  history,
  historyError,
  isLoadingHistory,
  onRefresh,
  onLoad,
}: ScenarioHistoryTableProps) {
  return (
    <section className="card overflow-hidden">
      <div className="p-6 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="panel-title">Saved scenarios</h2>
          <p className="panel-note">
            {storageMode === 'database'
              ? 'Kept in the database (MS SQL Server).'
              : storageMode === 'memory'
              ? 'No database is configured: the list is cleared when the backend restarts.'
              : 'Load one to continue from it.'}
          </p>
        </div>

        <button
          onClick={onRefresh}
          disabled={isLoadingHistory}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoadingHistory ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      <div className="table-scroll">
        <table className="w-full text-left text-xs text-slate-700">
          <thead className="bg-slate-50 text-slate-600 font-medium border-b border-slate-200">
            <tr>
              <th className="py-2.5 px-4 font-medium">Scenario</th>
              <th className="py-2.5 px-4 text-right font-medium">Normal month, change</th>
              <th className="py-2.5 px-4 text-right font-medium">Demand</th>
              <th className="py-2.5 px-4 text-right font-medium">Output, capacity</th>
              <th className="py-2.5 px-4 text-right font-medium">Shortage</th>
              <th className="py-2.5 px-4 text-right font-medium">Served</th>
              <th className="py-2.5 px-4 text-right font-medium">Revenue (THB)</th>
              <th className="py-2.5 px-4 font-medium">Capacity</th>
              <th className="py-2.5 px-4"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {historyError ? (
              <tr>
                <td colSpan={9} className="py-8 text-center text-rose-600">
                  Could not load the saved scenarios: {historyError}. Use Refresh to try again.
                </td>
              </tr>
            ) : history.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-8 text-center text-slate-400">
                  No saved scenarios yet. Run a simulation and press Save.
                </td>
              </tr>
            ) : (
              history.map((s, idx) => {
                const isBottleneck = s.shortage_qty > 0;
                return (
                  <tr key={s.scenario_id || idx} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-slate-900">{s.scenario_name}</div>
                      <div className="text-[11px] text-slate-400 flex items-center gap-1.5 mt-0.5">
                        <span>By {s.created_by || 'Unknown'}</span>
                        {s.created_at && (
                          <>
                            <span>{new Date(s.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                          </>
                        )}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 text-right tabular-nums">
                      <div>{s.base_demand.toLocaleString()}</div>
                      <div className={`text-[10px] font-bold ${s.demand_change_pct > 0 ? 'text-ube-600' : s.demand_change_pct < 0 ? 'text-amber-600' : 'text-slate-500'}`}>
                        {s.demand_change_pct > 0 ? `+${s.demand_change_pct}%` : `${s.demand_change_pct}%`}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 text-right tabular-nums font-bold text-slate-800">
                      {s.forecast_demand.toLocaleString()}
                    </td>

                    <td className="py-3.5 px-4 text-right tabular-nums">
                      <div>{s.actual_produce.toLocaleString()}</div>
                      <div className="text-[10px] text-slate-400">/ {s.capacity_limit.toLocaleString()}</div>
                    </td>

                    <td className="py-3.5 px-4 text-right tabular-nums">
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                          isBottleneck ? 'bg-rose-100 text-rose-700' : 'text-slate-400'
                        }`}
                      >
                        {s.shortage_qty > 0 ? s.shortage_qty.toLocaleString() : '-'}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-right tabular-nums font-bold">
                      <span
                        className={
                          s.service_level_pct >= 95
                            ? 'text-emerald-600'
                            : s.service_level_pct >= 85
                            ? 'text-amber-600'
                            : 'text-rose-600'
                        }
                      >
                        {s.service_level_pct.toFixed(1)}%
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-right tabular-nums text-slate-800">
                      {(s.revenue_thb / 1000000).toFixed(2)}M
                    </td>

                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-block px-2.5 py-1 rounded-full text-[10px] font-semibold ${
                          isBottleneck
                            ? 'bg-rose-100 text-rose-800 border border-rose-200'
                            : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                        }`}
                      >
                        {isBottleneck ? 'Exceeded' : 'Enough'}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-center">
                      <button
                        onClick={() => onLoad(s)}
                        className="px-2.5 py-1 rounded text-xs font-semibold text-ube-600 hover:bg-ube-50 transition-colors"
                      >
                        Load
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
