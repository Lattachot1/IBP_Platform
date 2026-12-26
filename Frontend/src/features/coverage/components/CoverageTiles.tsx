import { Tile, Tiles } from '@/components/ui/Tile';
import { formatDay, formatRounded, plural } from '@/lib/format';

import type { OrderCoverage } from '../api';

/** The open orders, and how much of them needs new production. */
export function CoverageTiles({ coverage }: { coverage: OrderCoverage }) {
  const t = coverage.totals;
  const share = t.open_tons > 0 ? Math.round((t.covered_tons / t.open_tons) * 100) : 100;
  return (
    <Tiles label="Orders and stock in figures">
      <Tile label="Open orders" value={formatRounded(t.open_tons)} unit="t" detail={`${plural(t.orders, 'order')} still to ship`} />
      <Tile
        label="Stock and lots in QC" value={formatRounded(t.stock_tons + t.qc_tons)} unit="t"
        detail={`${formatRounded(t.stock_tons)} t in stock, ${formatRounded(t.qc_tons)} t in QC`}
      />
      <Tile label="Covered by stock and QC" value={formatRounded(t.covered_tons)} unit="t" detail={`${share}% of the open orders`} />
      <Tile
        label="Still to produce for orders" value={formatRounded(t.to_produce_tons)} unit="t"
        detail={t.first_due ? `${plural(t.orders_to_produce, 'order')}, the first due ${formatDay(t.first_due)}` : 'Stock covers every open order'}
      />
      <Tile
        label="Cannot ship on time" value={formatRounded(t.late_orders)} unit={t.late_orders === 1 ? 'order' : 'orders'} tone={t.late_orders > 0 ? 'bad' : 'plain'}
        detail={t.late_orders > 0
          ? `${formatRounded(t.late_tons)} t due before new output leaves QC (${plural(coverage.qc_days, 'day')})`
          : 'New output can still reach every open order'}
      />
    </Tiles>
  );
}
