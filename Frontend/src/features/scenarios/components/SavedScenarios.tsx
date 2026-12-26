import { Trash2 } from 'lucide-react';

import { Delta } from '@/components/ui/Delta';
import { figureInfo, type PlanFigures } from '@/features/plans/figures';

import type { SavedScenario } from '../savedScenarios';

const COLUMNS: (keyof PlanFigures)[] = ['onTime', 'lateValue', 'margin'];

function Cells({ before, after }: { before: PlanFigures; after: PlanFigures | null }) {
  return (
    <>
      {COLUMNS.map((key) => (
        <td key={key} className="num whitespace-nowrap">
          {after && after[key] !== null
            ? <span className="inline-flex flex-col items-end leading-5"><span className="font-medium text-slate-900">{figureInfo(key).format(after[key]!)}</span><Delta figure={key} before={before} after={after} sameText="same" /></span>
            : <span className="text-slate-400">-</span>}
        </td>
      ))}
    </>
  );
}

/** The scenarios that were kept, side by side. */
export function SavedScenarios({ saved, planId, onOpen, onRemove }: {
  saved: SavedScenario[];
  planId: number;
  onOpen: (scenario: SavedScenario) => void;
  onRemove: (id: string) => void;
}) {
  if (!saved.length) return null;
  const headings = COLUMNS.map((key) => figureInfo(key).label);
  return (
    <section className="card overflow-hidden" aria-label="Kept scenarios">
      <div className="px-5 pb-3 pt-4">
        <h2 className="panel-title">Kept scenarios</h2>
        <p className="panel-note">Compared with the plan they were tried on. They are kept in this browser.</p>
      </div>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr><th rowSpan={2} className="align-bottom">Scenario</th><th colSpan={COLUMNS.length} className="border-l border-slate-200 text-center">Plan kept</th><th colSpan={COLUMNS.length} className="border-l border-slate-200 text-center">New plan</th><th rowSpan={2}><span className="sr-only">Actions</span></th></tr>
            <tr>{['kept', 'fresh'].flatMap((version) => headings.map((label, i) => <th key={version + label} className={`num whitespace-nowrap ${i === 0 ? 'border-l border-slate-200' : ''}`}>{label}</th>))}</tr>
          </thead>
          <tbody>
            {saved.map((item) => (
              <tr key={item.id}>
                <td className="min-w-56">
                  <button type="button" className="link text-left" onClick={() => onOpen(item)}>{item.name}</button>
                  {item.planId !== planId && <span className="block text-xs text-slate-600">on {item.planName}</span>}
                </td>
                <Cells before={item.current} after={item.kept} />
                <Cells before={item.current} after={item.fresh} />
                <td><button type="button" className="icon-btn" aria-label={`Remove ${item.name}`} onClick={() => onRemove(item.id)}><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
