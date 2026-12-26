import { useState } from 'react';
import { FolderOpen, Trash2 } from 'lucide-react';

import { Popover } from '@/components/ui/Popover';
import { addDays } from '@/lib/dates';
import { describeFailure } from '@/lib/apiClient';
import { formatRounded, formatShortDay, plural } from '@/lib/format';
import { useLoad } from '@/lib/useLoad';

import { deletePlan, listPlans, makePlanCurrent, type SavedPlan } from './api';
import { useCurrentPlan } from './CurrentPlan';
import { figuresOf } from './figures';

function PlanList({ openId, unsaved, onOpen, close }: { openId: number | null; unsaved: boolean; onOpen: (id: number) => Promise<void>; close: () => void }) {
  const { data, error, reload } = useLoad(listPlans);
  const { current, reload: reloadCurrent } = useCurrentPlan();
  const [problem, setProblem] = useState<string | null>(null);
  /** the plan whose next click needs a second one */
  const [sure, setSure] = useState<{ id: number; action: 'open' | 'delete' } | null>(null);

  async function run(action: () => Promise<unknown>) {
    setProblem(null);
    setSure(null);
    try {
      await action();
    } catch (err) {
      setProblem(describeFailure(err));
    }
  }

  function open(plan: SavedPlan) {
    if (unsaved && sure?.id !== plan.plan_id) return setSure({ id: plan.plan_id, action: 'open' });
    void run(async () => {
      await onOpen(plan.plan_id);
      close();
    });
  }

  function remove(plan: SavedPlan) {
    if (sure?.id !== plan.plan_id || sure.action !== 'delete') return setSure({ id: plan.plan_id, action: 'delete' });
    void run(async () => {
      await deletePlan(plan.plan_id);
      await reload();
    });
  }

  return (
    <div>
      {(problem ?? error) && <p role="alert" className="px-4 py-3 text-sm text-rose-700">{problem ?? error}</p>}
      {data?.length === 0 && <p className="px-4 py-5 text-sm text-slate-600">No plan has been saved yet.</p>}
      <ul className="divide-y divide-slate-100">
        {data?.map((plan) => {
          const { request } = plan;
          const live = current.status === 'ready' && current.plan.plan_id === plan.plan_id ? figuresOf(current.result, null) : null;
          const { tons, orders, onTime, conflicts } = live
            ? { ...live, tons: live.production }
            : { tons: plan.kpis.total_tons, orders: plan.kpis.orders_in_horizon, onTime: plan.kpis.orders_on_time, conflicts: plan.kpis.conflicts };
          const end = addDays(request.start_date, request.horizon_days - 1);
          return (
            <li key={plan.plan_id} className={`px-4 py-3 ${plan.plan_id === openId ? 'bg-ube-50' : ''}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium text-slate-900">{plan.name}</span>
                    {plan.current && <span className="chip bg-ube-600 text-white">Current</span>}
                  </div>
                  <div className="mt-0.5 text-xs leading-5 text-slate-600">
                    {formatShortDay(request.start_date)} to {formatShortDay(end)}, {formatRounded(tons)} t
                    {orders !== undefined && `, ${formatRounded(onTime)} of ${formatRounded(orders)} orders on time${live ? '' : ' when it was saved'}`}
                    {conflicts > 0 && <span className="text-rose-700">, {plural(conflicts, 'broken rule')}</span>}
                  </div>
                  {plan.note && <div className="mt-0.5 text-xs leading-5 text-slate-600">{plan.note}</div>}
                </div>
                {!plan.current && (
                  <button type="button" className={`icon-btn shrink-0 ${sure?.id === plan.plan_id && sure.action === 'delete' ? 'px-2 text-xs font-medium text-rose-700' : ''}`} aria-label={`Delete ${plan.name}`} onClick={() => remove(plan)}>
                    {sure?.id === plan.plan_id && sure.action === 'delete' ? 'Delete?' : <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                  </button>
                )}
              </div>
              <div className="mt-2 flex gap-2">
                <button type="button" className="btn btn-sm" onClick={() => open(plan)}>
                  {sure?.id === plan.plan_id && sure.action === 'open' ? 'Open and lose the changes' : 'Open'}
                </button>
                {!plan.current && (
                  <button type="button" className="btn btn-sm" onClick={() => void run(async () => {
                    await makePlanCurrent(plan.plan_id);
                    await Promise.all([reload(), reloadCurrent()]);
                  })}>Make current</button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Every saved plan: open one, make it the current plan, or delete it. */
export function SavedPlansMenu({ openId, unsaved, onOpen }: { openId: number | null; unsaved: boolean; onOpen: (id: number) => Promise<void> }) {
  return (
    <Popover width="w-[400px]" button={<><FolderOpen className="h-4 w-4" aria-hidden="true" />Saved plans</>}>
      {(close) => <PlanList openId={openId} unsaved={unsaved} onOpen={onOpen} close={close} />}
    </Popover>
  );
}
