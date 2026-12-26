import { useState } from 'react';
import { ChevronRight } from 'lucide-react';

import { GroupName } from '@/components/ui/GroupName';
import { Slider } from '@/components/ui/Slider';
import { signedPct } from '@/lib/format';

import { groupsOf } from '../../scenario';
import type { ScenarioSession } from '../../ScenarioSession';
import { Lever } from './Lever';

/** More or less demand than the forecast, for everything or for one product group. */
export function DemandLever({ session }: { session: ScenarioSession }) {
  const { base, scenario, change, words } = session;
  const [perProduct, setPerProduct] = useState(false);
  const { demandPct, groupPct } = scenario;
  return (
    <Lever title="Demand" changed={demandPct !== 0 || Object.values(groupPct).some((pct) => pct !== 0)} onReset={() => change({ demandPct: 0, groupPct: {} })}>
      <Slider label="All products, against the forecast" min={-30} max={50} step={5} value={demandPct} format={signedPct} onChange={(pct) => change({ demandPct: pct })} />
      <button type="button" aria-expanded={perProduct} onClick={() => setPerProduct(!perProduct)} className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900">
        <ChevronRight className={`h-3.5 w-3.5 transition-transform ${perProduct ? 'rotate-90' : ''}`} aria-hidden="true" />Per product
      </button>
      {perProduct && (
        <div className="mt-3 space-y-3.5">
          {groupsOf(base!.result).map((group) => (
            <Slider
              key={group} label={<GroupName group={group}>{words!.groupName(group)}</GroupName>} min={-50} max={50} step={5} format={signedPct}
              value={groupPct[group] ?? 0} onChange={(pct) => change({ groupPct: { ...groupPct, [group]: pct } })}
            />
          ))}
        </div>
      )}
    </Lever>
  );
}
