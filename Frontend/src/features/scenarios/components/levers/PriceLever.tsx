import { Segmented } from '@/components/ui/Segmented';
import { Slider } from '@/components/ui/Slider';
import { atMonth, type EconomicsCaseId } from '@/features/plans/figures';
import { addDays, monthOf } from '@/lib/dates';
import { formatMonth, formatPrice, signedPct } from '@/lib/format';

import type { ScenarioSession } from '../../ScenarioSession';
import { Lever } from './Lever';

/** The butadiene price the money figures follow. */
export function PriceLever({ session }: { session: ScenarioSession }) {
  const { base, scenario, change, economics, money, pricesError } = session;
  const { start_date, horizon_days } = base!.result;
  const month = monthOf(addDays(start_date, horizon_days - 1));
  const price = economics && atMonth(economics.cases[money]?.butadiene, month);
  return (
    <Lever title="Butadiene price" changed={money !== 'base'} onReset={() => change({ price: 'base', pricePct: 0 })}>
      {economics ? (
        <>
          <Segmented<EconomicsCaseId>
            label="Price path" value={scenario.price} onChange={(id) => change({ price: id })}
            options={[
              { id: 'low', label: 'Low', hint: 'The low end of the forecast (P10)' }, { id: 'base', label: 'Expected', hint: 'The middle of the forecast' },
              { id: 'high', label: 'High', hint: 'The high end of the forecast (P90)' }, { id: 'changed', label: 'Own' },
            ]}
          />
          {scenario.price === 'changed' && (
            <div className="mt-3"><Slider label="Against the expected price" min={-40} max={80} step={5} value={scenario.pricePct} format={signedPct} onChange={(pricePct) => change({ pricePct })} /></div>
          )}
          {price !== null && <p className="mt-2 text-xs leading-5 text-slate-600">{formatPrice(price)} a ton in {formatMonth(month)}. Selling prices follow a month or two later.</p>}
        </>
      ) : <p className="text-sm text-slate-600">{pricesError ? `No prices: ${pricesError}` : 'Loading the prices'}</p>}
    </Lever>
  );
}
