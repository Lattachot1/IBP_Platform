import { Delta } from '@/components/ui/Delta';
import { Tile, Tiles } from '@/components/ui/Tile';
import type { PlanFigures } from '@/features/plans/figures';
import { marginOf } from '@/features/plans/figures';
import { butadieneNeed } from '@/features/prices/outlook';
import type { Version } from '@/features/scenarios/components/Comparison';
import type { ScenarioSession } from '@/features/scenarios/ScenarioSession';
import { formatPrice, formatRounded, formatUsd, plural } from '@/lib/format';

/** The five figures of a plan; with a scenario, also how they differ from the current plan. */
export function SituationTiles({ session, version, current }: { session: ScenarioSession; version: Version; current: Version }) {
  const { economics, pricesError } = session;
  const { figures, result } = version;
  const delta = (figure: keyof PlanFigures) => (version.id === 'current' ? null : <Delta figure={figure} before={current.figures} after={figures} className="mt-1" />);
  const days = result.days.length;
  const need = economics ? butadieneNeed(result, economics) : [];
  const tons = need.reduce((sum, month) => sum + month.tons, 0);
  const price = (which: 'low' | 'base' | 'high') => need.reduce((sum, month) => sum + month.cost[which], 0) / Math.max(1, tons);
  const margins = economics && [marginOf(result, economics, 'low'), marginOf(result, economics, 'high')].sort((a, b) => a - b);
  return (
    <Tiles label="Figures">
      <Tile label="Orders on time" value={formatRounded(figures.onTime)} unit={`of ${formatRounded(figures.orders)}`} hint="Orders that are ready on their loading date">
        <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-slate-200" aria-hidden="true"><div className="h-full rounded-full bg-ube-600" style={{ width: `${figures.onTimePct}%` }} /></div>
        {delta('onTime')}
      </Tile>
      <Tile
        label="Late orders" value={figures.lateValue === null ? formatRounded(figures.lateTons) : formatUsd(figures.lateValue)} unit={figures.lateValue === null ? 't' : undefined}
        detail={`${plural(figures.late + figures.notCovered, 'order')}, ${formatRounded(figures.lateTons)} t`} hint="At the expected selling price"
      >
        {delta(figures.lateValue === null ? 'lateTons' : 'lateValue')}
      </Tile>
      <Tile label="Production" value={formatRounded(figures.production)} unit="t" detail={`${formatRounded(figures.production / Math.max(1, days))} t a day, ${plural(figures.changeovers, 'changeover day')}`}>{delta('production')}</Tile>
      <Tile
        label="Butadiene price" value={economics && tons ? formatPrice(price('base')) : '-'} unit="a ton"
        detail={economics && tons ? `Forecast, ${formatPrice(price('low'))} to ${formatPrice(price('high'))}` : pricesError ? 'No price data' : 'Loading'}
        hint="Average over the months of the plan. The range is P10 to P90 of the forecast."
      />
      <Tile
        label="Margin over butadiene" value={figures.margin === null ? '-' : formatUsd(figures.margin)}
        detail={margins ? `${formatUsd(margins[0])} to ${formatUsd(margins[1])} with the price` : undefined}
        hint="Output at forecast selling prices minus the butadiene in it. Other costs are not in the client files."
      >
        {delta('margin')}
      </Tile>
    </Tiles>
  );
}
