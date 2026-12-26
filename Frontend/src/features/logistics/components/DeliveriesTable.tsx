import { memo, useMemo, useState } from 'react';
import { X } from 'lucide-react';

import { GroupName } from '@/components/ui/GroupName';
import { Segmented } from '@/components/ui/Segmented';
import type { OptimizeResult } from '@/features/optimize/types';
import { groupsOfMaterials } from '@/features/plans/figures';
import { formatRounded, formatShortDay, plural } from '@/lib/format';

import { delayOf, isLateDelivery, type Cause, type Delivery } from '../deliveries';
import type { Logistics } from '../useLogistics';
import { placeTitle } from './GlobeStage';

const LISTED = 12;
const WHY: Record<Cause, string> = { factory: 'not ready in time', voyage: 'longer voyage', both: 'both reasons' };

type Filter = 'delayed' | 'late' | 'all';

/** Every order of the plan with the days it leaves and arrives. */
export const DeliveriesTable = memo(function DeliveriesTable({ result, before, after, describe, isActive, selected, onSelect }: {
  result: OptimizeResult;
  before: Delivery[];
  after: Delivery[];
  describe: Logistics['describe'];
  isActive: boolean;
  /** only this destination */
  selected: string | null;
  onSelect: (route: string | null) => void;
}) {
  const [wanted, setFilter] = useState<Filter | null>(null);
  const [all, setAll] = useState(false);
  const names = useMemo(() => Object.fromEntries((result.planning?.products ?? []).map((p) => [p.material_no, p.description])), [result]);
  const groups = useMemo(() => groupsOfMaterials(result), [result]);
  const lists = useMemo(() => {
    const earlier = new Map(before.map((d) => [d.key, d]));
    const here = selected ? after.filter((d) => d.place?.id === selected) : after;
    const weight = (d: Delivery) => d.order.open_tons * Math.min(60, d.lateDays ?? 60);
    return {
      delayed: here.filter((d) => delayOf(earlier.get(d.key), d) !== 0).sort((a, b) => weight(b) - weight(a)),
      late: here.filter(isLateDelivery).sort((a, b) => weight(b) - weight(a)),
      all: here,
    };
  }, [before, after, selected]);
  const filter = wanted && (wanted !== 'delayed' || isActive) ? wanted : isActive ? 'delayed' : 'late';
  const rows = lists[filter];
  const place = selected ? after.find((d) => d.place?.id === selected)?.place : null;

  return (
    <section className="card overflow-hidden" aria-label="Deliveries">
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 pb-3 pt-4">
        <div>
          <h2 className="panel-title">Deliveries</h2>
          <p className="panel-note">Planned arrival: the loading date plus the usual wait at the port and the usual voyage. The client files name no arrival dates.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {place && <button type="button" className="btn btn-sm" onClick={() => onSelect(null)}>{placeTitle(place)}<X className="h-3.5 w-3.5" aria-hidden="true" /><span className="sr-only">Show every destination</span></button>}
          <Segmented<Filter>
            label="Which orders" value={filter} onChange={(id) => { setFilter(id); setAll(false); }}
            options={[
              ...(isActive ? [{ id: 'delayed' as const, label: `Later than in the plan, ${lists.delayed.length}` }] : []),
              { id: 'late', label: `Late, ${lists.late.length}` }, { id: 'all', label: `All, ${lists.all.length}` },
            ]}
          />
        </div>
      </div>
      {!rows.length ? <p className="border-t border-slate-200 px-5 py-4 text-sm text-slate-600">{filter === 'delayed' ? 'No order arrives later than in the current plan.' : 'No order arrives late.'}</p> : (
        <div className="table-scroll">
          <table className="data-table min-w-[900px]">
            <thead>
              <tr>
                <th scope="col">Order</th><th scope="col">Product</th><th scope="col">To</th><th scope="col" className="num">Tons</th><th scope="col" className="whitespace-nowrap">Loading date</th>
                <th scope="col">Leaves</th><th scope="col" className="whitespace-nowrap">Planned arrival</th><th scope="col">Arrives</th><th scope="col">Late</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, all ? undefined : LISTED).map((d) => (
                <tr key={d.key}>
                  <td className="whitespace-nowrap tabular-nums">{d.key}</td>
                  <td><GroupName group={groups[d.order.material_no]}>{names[d.order.material_no] ?? d.order.material_no}</GroupName></td>
                  <td>{describe(d.order) || 'not known'}{d.byTruck && <span className="text-xs text-slate-600"> by truck</span>}</td>
                  <td className="num">{formatRounded(d.order.open_tons)}</td>
                  <td className="whitespace-nowrap">{formatShortDay(d.order.due_date)}</td>
                  <td className="whitespace-nowrap">{d.leaves ? formatShortDay(d.leaves) : '-'}</td>
                  <td className="whitespace-nowrap">{formatShortDay(d.planned)}</td>
                  <td className="whitespace-nowrap">
                    {d.arrives ? formatShortDay(d.arrives) : 'not covered'}
                    {d.arrivesBy && d.arrivesBy !== d.arrives && <span className="block text-xs text-slate-600" title="Nine out of ten shipments arrive by then">9 in 10 by {formatShortDay(d.arrivesBy)}</span>}
                  </td>
                  <td>
                    {isLateDelivery(d) ? (
                      <><span className="whitespace-nowrap font-medium text-rose-700">{d.lateDays === null ? 'not covered' : plural(d.lateDays, 'day')}</span>{d.lateDays !== null && d.cause && <span className="block whitespace-nowrap text-xs text-slate-600" title={d.cause === 'both' ? `${WHY.factory}, and a ${WHY.voyage}` : undefined}>{WHY[d.cause]}</span>}</>
                    ) : <span className="text-slate-500">on time</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rows.length > LISTED && <button type="button" className="link px-5 py-3 text-xs" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${rows.length}`}</button>}
    </section>
  );
});
