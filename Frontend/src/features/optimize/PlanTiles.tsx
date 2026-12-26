import { Delta } from '@/components/ui/Delta';
import { Tile, Tiles } from '@/components/ui/Tile';
import { figuresOf, type PlanFigures } from '@/features/plans/figures';
import type { Economics } from '@/features/prices/api';
import { formatPrice, formatRounded, formatUsd, plural } from '@/lib/format';

import type { PlanSession } from './PlanSession';

/** What the plan achieves, and how that differs from the version it is compared with. */
export function PlanTiles({ session, economics }: { session: PlanSession; economics: Economics | null }) {
  const { plan, reference } = session;
  const now = figuresOf(plan!.result, economics);
  const then = reference && figuresOf(reference.result, economics);
  /** the change takes the place of the detail: the page does not move while a campaign is dragged */
  const detail = (figure: keyof PlanFigures, text: string) => (then ? <Delta figure={figure} before={then} after={now} /> : text);
  const days = plan!.result.horizon_days;
  return (
    <Tiles label={reference ? `Figures of the plan, compared with ${reference.label}` : 'Figures of the plan'}>
      <Tile label="Orders on time" value={formatRounded(now.onTime)} unit={`of ${formatRounded(now.orders)}`}
        detail={detail('onTime', `${Math.round(now.onTimePct)}% of the orders due`)} hint="Orders due in the plan that are ready on their loading date" />
      <Tile label="Late orders" value={formatRounded(now.lateTons)} unit="t" tone={now.lateTons > 0.5 ? 'bad' : 'plain'}
        detail={detail('lateTons', `${plural(now.late + now.notCovered, 'order')}${now.lateValue === null ? '' : `, worth ${formatUsd(now.lateValue)}`}`)}
        hint="Late or not covered in this plan" />
      <Tile label="Production" value={formatRounded(now.production)} unit="t" detail={detail('production', `${formatRounded(now.production / days)} t a day`)} />
      <Tile label="Changeover days" value={formatRounded(now.changeovers)} detail={detail('changeovers', 'Days that switch grade')} />
      <Tile label="Forecast not covered" value={formatRounded(now.forecastShort)} unit="t" detail={detail('forecastShort', 'Expected, but not made')}
        hint="Demand that is expected, not ordered yet, and not produced in the plan" />
      {now.margin !== null && (
        <Tile label="Margin over butadiene" value={formatUsd(now.margin)} detail={detail('margin', `${formatPrice(now.margin / now.production)} per ton`)}
          hint="Output at the forecast selling prices, less the butadiene in it. Other costs are not in the client files." />
      )}
    </Tiles>
  );
}
