import { useState } from 'react';
import { RefreshCw } from 'lucide-react';

import { GroupName } from '@/components/ui/GroupName';
import { Segmented } from '@/components/ui/Segmented';
import { formatMonth, formatRounded, plural } from '@/lib/format';

import { demandError, type PlanForm } from '../planForm';
import type { GradeMeta } from '../types';
import type { PlanningDemand } from '../usePlanningDemand';

const tonsFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });

/** What to plan for: the orders, with or without the forecast, and any amount typed over them. */
export function DemandInputs({ form, demand, grades, disabled = false }: { form: PlanForm; demand: PlanningDemand; grades: GradeMeta[]; disabled?: boolean }) {
  const { months, products, floors, orderedTons, plannedTons, loading, error, load, update, ordersOnly } = demand;
  const [group, setGroup] = useState('');
  const onTop = plannedTons - orderedTons;
  const visible = group ? products.filter((product) => product.group_code === group) : products;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          label="Plan for"
          value={form.withForecast ? 'forecast' : 'orders'}
          onChange={(id) => (id === 'forecast' ? void load(true) : ordersOnly())}
          options={[
            { id: 'orders', label: 'Orders only', disabled: disabled || loading },
            { id: 'forecast', label: 'Orders and forecast', disabled: disabled || loading },
          ]}
        />
        {form.withForecast && (
          <button type="button" className="btn btn-sm" disabled={disabled || loading} onClick={() => void load(true)} title="Read the forecast again; amounts typed here are replaced">
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />{loading ? 'Loading' : 'Latest forecast'}
          </button>
        )}
        <label className="ml-auto">
          <span className="sr-only">Show the products of one group</span>
          <select className="field py-1.5 text-[13px]" value={group} onChange={(e) => setGroup(e.target.value)}>
            <option value="">All groups</option>
            {grades.filter((grade) => products.some((product) => product.group_code === grade.id)).map((grade) => (
              <option key={grade.id} value={grade.id}>{grade.disp}</option>
            ))}
          </select>
        </label>
      </div>
      {products.length > 0 && (
        <p className="mt-3 text-sm text-slate-700">
          {onTop > 0.5
            ? <><b className="font-semibold">{formatRounded(plannedTons)} t</b> in {plural(months.length, 'month')}: {formatRounded(orderedTons)} t of orders, shipped ones included, and {formatRounded(onTop)} t of forecast above them.</>
            : <><b className="font-semibold">{formatRounded(orderedTons)} t</b> in {plural(months.length, 'month')}: the actual orders only, shipped ones included.</>}
        </p>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-rose-700">Could not load the demand: {error}</p>}
      {demand.invalid && <p role="alert" className="mt-2 text-sm text-rose-700">Correct the marked amounts before you make a plan.</p>}

      <div className="mt-3 max-h-80 overflow-auto rounded-lg border border-slate-200">
        <table className="w-full text-left text-[13px] text-slate-700" aria-label="Monthly demand in tons per product">
          <thead className="sticky top-0 z-10 bg-slate-50 text-xs text-slate-600">
            <tr>
              <th scope="col" className="px-3 py-2 font-medium">Product</th>
              {months.map((month) => <th key={month} scope="col" className="whitespace-nowrap px-3 py-2 text-right font-medium">{formatMonth(month)}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {visible.map((product) => (
              <tr key={product.material_no}>
                <th scope="row" className="px-3 py-1.5 font-normal">
                  <GroupName group={product.group_code}>{product.description}</GroupName>
                  <div className="pl-[18px] text-xs text-slate-500">{product.material_no}{!product.is_active && ', orders only'}</div>
                </th>
                {months.map((month) => {
                  const floor = floors[month]?.[product.material_no];
                  const raw = form.monthlyDemand[month]?.[product.material_no];
                  const issue = demandError(raw ?? '', floor ?? 0);
                  const noteId = `demand-${product.material_no}-${month}`;
                  return (
                    <td key={month} className="px-3 py-1.5 text-right align-top">
                      <input
                        aria-label={`Demand ${product.description} ${month.slice(0, 7)}`}
                        aria-describedby={noteId}
                        aria-invalid={issue ? true : undefined}
                        className={`w-24 rounded-md border px-2 py-1 text-right tabular-nums focus-visible:outline focus-visible:outline-2 focus-visible:outline-ube-600 disabled:bg-slate-50 ${issue ? 'border-rose-400 bg-rose-50' : 'border-slate-300'}`}
                        inputMode="decimal"
                        value={raw ?? (floor !== undefined ? String(floor) : '')}
                        placeholder={floor !== undefined ? String(floor) : '-'}
                        disabled={disabled || loading || !product.is_active}
                        onFocus={(e) => e.currentTarget.select()}
                        onChange={(e) => update(month, product.material_no, e.target.value)}
                      />
                      <div id={noteId} className={`mt-0.5 text-xs ${issue ? 'text-rose-700' : 'text-slate-500'}`}>
                        {issue ?? (floor ? `${tonsFormat.format(floor)} ordered` : 'no orders')}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
            {!visible.length && (
              <tr><td colSpan={months.length + 1} className="px-3 py-4 text-slate-600">{loading ? 'Loading the products' : 'No products to plan'}</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs leading-5 text-slate-600">
        The forecast is made per product group. Its part above the orders is split over the products like the orders of that month, and is due by the end of the month.
      </p>
    </div>
  );
}
