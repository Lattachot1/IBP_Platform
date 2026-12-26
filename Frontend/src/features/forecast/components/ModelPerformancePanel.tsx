import { GroupName } from '@/components/ui/GroupName';
import { groupOfProduct } from '@/features/optimize/grades';
import { formatShare } from '@/lib/format';

import type { ModelsResponse } from '../api';
import { HORIZON_MAX } from '../horizon';
import { SHORT_MONTHS, modelFor, modelName } from '../outlook';

/** The error of each forecast on past months, and the model that makes it. */
export function ModelPerformancePanel({ report }: { report: ModelsResponse }) {
  const worst = Math.max(0.01, ...report.models.flatMap((m) => [m.wape ?? 0, m.wape_long ?? 0]));
  return (
    <section className="card overflow-hidden" aria-labelledby="forecast-accuracy">
      <div className="px-5 pb-3 pt-4">
        <h2 id="forecast-accuracy" className="panel-title">How good are these forecasts?</h2>
        <p className="panel-note">
          The average error as a share of demand, on past months the models had not seen. A trained model is only used where it beats repeating the same month of last year.
        </p>
      </div>
      <div className="table-scroll">
        <table className="data-table min-w-[720px]">
          <thead>
            <tr>
              <th>Product group</th>
              <th>Error, 1 to {SHORT_MONTHS} months ahead</th>
              <th>Error, {SHORT_MONTHS + 1} to {HORIZON_MAX} months ahead</th>
              <th className="num" title={`Past months that fell inside the expected range, 1 to ${SHORT_MONTHS} months ahead. It should be 80%.`}>Inside the range</th>
            </tr>
          </thead>
          <tbody>
            {report.models.map((model) => (
              <tr key={model.product_id}>
                <td className="font-medium text-slate-900"><GroupName group={groupOfProduct(model.product_id)} /></td>
                {[1, SHORT_MONTHS + 1].map((ahead) => {
                  const { name, wape } = modelFor(model, ahead);
                  return (
                    <td key={ahead}>
                      <span className="flex items-center gap-2.5">
                        <span className="h-2 w-24 shrink-0 rounded-full bg-slate-100" aria-hidden="true">
                          <span className="block h-2 rounded-full bg-ube-600" style={{ width: `${((wape ?? 0) / worst) * 100}%` }} />
                        </span>
                        <span className="w-12 text-right font-medium tabular-nums text-slate-900">{formatShare(wape)}</span>
                        <span className="text-xs text-slate-600">{modelName(name)}</span>
                      </span>
                    </td>
                  );
                })}
                <td className="num">{formatShare(model.coverage_empirical, 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-600">
        Last trained {new Date(report.trained_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}.
      </p>
    </section>
  );
}
