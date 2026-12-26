'use client';

import { useState } from 'react';

import { PageShell } from '@/components/PageShell';
import { Tabs } from '@/components/ui/Tabs';
import { Tile, Tiles } from '@/components/ui/Tile';
import { getForecastGrid } from '@/features/coverage/api';
import { useCurrentPlan } from '@/features/plans/CurrentPlan';
import { atMonth } from '@/features/plans/figures';
import type { Economics } from '@/features/prices/api';
import { ButadienePanel } from '@/features/prices/components/ButadienePanel';
import { MarginOutlook } from '@/features/prices/components/MarginOutlook';
import { PriceProblem } from '@/features/prices/components/PriceProblem';
import { SellingPricePanel } from '@/features/prices/components/SellingPricePanel';
import { salesByMonth, total } from '@/features/prices/outlook';
import { useEconomics } from '@/features/prices/useEconomics';
import { monthOf, todayIso } from '@/lib/dates';
import { formatMonth, formatPrice } from '@/lib/format';
import { useLoad } from '@/lib/useLoad';

type PriceTab = 'butadiene' | 'selling' | 'margin';

/** The demand forecast of the months that also have a price forecast, from this month on. */
async function demandOf(economics: Economics) {
  const months = economics.months.filter((month) => month >= monthOf(todayIso()));
  const shown = months.length ? months : economics.months;
  return getForecastGrid(shown[0], shown.length);
}

export default function PricesPage() {
  const { data: economics, error, reload } = useEconomics();
  const demand = useLoad(async () => (economics ? demandOf(economics) : null), economics);
  const { current } = useCurrentPlan();
  const [tab, setTab] = useState<PriceTab>('butadiene');
  const ready = current.status === 'ready' ? current : null;

  return (
    <PageShell
      title="Prices"
      description="Butadiene is the main raw material. What rubber sells for follows its price one to two months later."
    >
      {error && !economics && <PriceProblem error={error} onRetry={reload} />}
      {!economics && !error && <p className="card px-5 py-4 text-sm text-slate-600">Loading the prices</p>}
      {economics && (
        <div className="space-y-4">
          <PriceTiles economics={economics} cells={demand.data} />
          <Tabs<PriceTab>
            label="Prices"
            value={tab}
            onChange={setTab}
            tabs={[{ id: 'butadiene', label: 'Butadiene' }, { id: 'selling', label: 'Selling prices' }, { id: 'margin', label: 'Revenue and margin' }]}
          >
            {tab === 'butadiene' && <ButadienePanel plan={ready?.result ?? null} planName={ready?.plan.name ?? null} economics={economics} />}
            {tab === 'selling' && <SellingPricePanel economics={economics} />}
            {tab === 'margin' && (demand.data
              ? <MarginOutlook cells={demand.data} base={economics} />
              : <p className="card px-5 py-4 text-sm text-slate-600">{demand.error ? `The demand forecast could not be loaded: ${demand.error}` : 'Loading the demand forecast'}</p>)}
          </Tabs>
        </div>
      )}
    </PageShell>
  );
}

function PriceTiles({ economics, cells }: { economics: Economics; cells: Parameters<typeof salesByMonth>[0] | null }) {
  const { cases, months } = economics;
  const last = months[months.length - 1];
  const at = (which: 'low' | 'base' | 'high') => atMonth(cases[which].butadiene, last)!;
  const sales = cells && { low: total(salesByMonth(cells, economics, 'low')), base: total(salesByMonth(cells, economics, 'base')), high: total(salesByMonth(cells, economics, 'high')) };
  const perTon = (which: 'low' | 'base' | 'high') => sales![which].margin / sales![which].tons;
  return (
    <Tiles label="Prices at a glance">
      <Tile label={`Butadiene, ${formatMonth(economics.last_month)}`} value={formatPrice(economics.last_butadiene)} unit="a ton" detail="The last known month" />
      <Tile label={`Butadiene, ${formatMonth(last)}`} value={formatPrice(at('base'))} unit="a ton" detail={`Expected, from ${formatPrice(at('low'))} to ${formatPrice(at('high'))}`} />
      {sales && sales.base.tons > 0 && (
        <>
          <Tile label="Rubber, average price" value={formatPrice(sales.base.revenue / sales.base.tons)} unit="a ton" detail="Of the demand forecast at forecast prices" />
          <Tile
            label="Margin over butadiene" value={formatPrice(perTon('base'))} unit="a ton" detail={`${formatPrice(perTon('high'))} if butadiene is high`}
            hint="Selling price less the butadiene in a ton of rubber. Other costs are not in the client files."
          />
        </>
      )}
    </Tiles>
  );
}
