import { Play, RefreshCw, Save } from 'lucide-react';

interface SimulatorFormProps {
  scenarioName: string;
  setScenarioName: (value: string) => void;
  baseDemand: number;
  setBaseDemand: (value: number) => void;
  demandChangePct: number;
  setDemandChangePct: (value: number) => void;
  createdBy: string;
  setCreatedBy: (value: string) => void;
  isSimulating: boolean;
  isSaving: boolean;
  /** False until the backend has computed the shown result: Save stays disabled */
  resultLive: boolean;
  onRun: () => void;
  onSave: () => void;
}

// What-if inputs and the Run / Save actions
export function SimulatorForm({
  scenarioName,
  setScenarioName,
  baseDemand,
  setBaseDemand,
  demandChangePct,
  setDemandChangePct,
  createdBy,
  setCreatedBy,
  isSimulating,
  isSaving,
  resultLive,
  onRun,
  onSave,
}: SimulatorFormProps) {
  return (
    <div className="lg:col-span-5 card p-6 flex flex-col justify-between">
      <div>
        <h2 className="panel-title mb-4">Scenario</h2>

        <div className="space-y-4 text-sm">
          {/* Scenario Name */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Name
            </label>
            <input
              type="text"
              value={scenarioName}
              onChange={(e) => setScenarioName(e.target.value)}
              placeholder="e.g. Q4 peak demand"
              maxLength={100}
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-ube-500 focus:border-ube-500 bg-slate-50/50"
            />
          </div>

          {/* Base Demand Input */}
          <div>
            <div className="flex justify-between items-center mb-1">
              <label className="text-xs font-semibold text-slate-600">
                Demand in a normal month
              </label>
              <span className="text-xs text-slate-500 tabular-nums">
                {Number(baseDemand).toLocaleString()} units/mo
              </span>
            </div>
            <div className="relative">
              <input
                type="number"
                value={baseDemand}
                onChange={(e) => setBaseDemand(Number(e.target.value))}
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-ube-500 focus:border-ube-500 bg-slate-50/50"
                min={1000}
                step={500}
              />
              <span className="absolute right-3 top-2 text-xs text-slate-400 pointer-events-none">
                Units
              </span>
            </div>
          </div>

          {/* Demand Change Percentage */}
          <div>
            <div className="flex justify-between items-center mb-1">
              <label className="text-xs font-semibold text-slate-600">
                Change in demand
              </label>
              <span
                className={`text-xs font-bold tabular-nums px-2 py-0.5 rounded ${
                  demandChangePct > 0
                    ? 'bg-ube-100 text-ube-700'
                    : demandChangePct < 0
                    ? 'bg-amber-100 text-amber-700'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {demandChangePct > 0 ? `+${demandChangePct}%` : `${demandChangePct}%`}
              </span>
            </div>
            <input
              type="range"
              min={-50}
              max={100}
              step={5}
              value={demandChangePct}
              onChange={(e) => setDemandChangePct(Number(e.target.value))}
              className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-ube-600"
            />
            <div className="flex justify-between text-[10px] text-slate-400 mt-1">
              <span>-50%</span>
              <span>+100%</span>
            </div>
          </div>

          {/* Created By / Role */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Prepared by
            </label>
            <input
              type="text"
              value={createdBy}
              onChange={(e) => setCreatedBy(e.target.value)}
              maxLength={50}
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-ube-500 focus:border-ube-500 bg-slate-50/50"
            />
          </div>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="pt-6 mt-6 border-t border-slate-100 flex items-center gap-3">
        <button
          onClick={onRun}
          disabled={isSimulating}
          className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-ube-600 hover:bg-ube-700 active:bg-ube-800 shadow-sm transition-colors disabled:opacity-50"
        >
          {isSimulating ? (
            <>
              <RefreshCw className="w-4 h-4 animate-spin" />
              <span>Calculating…</span>
            </>
          ) : (
            <>
              <Play className="w-4 h-4 fill-current" />
              <span>Run simulation</span>
            </>
          )}
        </button>

        <button
          onClick={onSave}
          disabled={isSaving || !resultLive}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 active:bg-slate-300 transition-colors disabled:opacity-50"
          title={resultLive ? 'Keep this scenario in the list below' : 'Run a simulation on the backend first'}
        >
          <Save className="w-4 h-4 text-slate-600" />
          <span>Save</span>
        </button>
      </div>
    </div>
  );
}
