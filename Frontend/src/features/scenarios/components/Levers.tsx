import type { PlannedOrder } from '@/features/optimize/types';

import type { ScenarioSession } from '../ScenarioSession';
import { CargoLever } from './levers/CargoLever';
import { DemandLever } from './levers/DemandLever';
import { ObjectiveLever } from './levers/ObjectiveLever';
import { OrdersLever } from './levers/OrdersLever';
import { PriceLever } from './levers/PriceLever';
import { QcLever } from './levers/QcLever';
import { StopLever } from './levers/StopLever';

/** Everything a scenario can change, one block per question; two beside each other where the outcome stands below. */
export function Levers({ session, customer }: { session: ScenarioSession; customer?: (order: PlannedOrder) => string }) {
  return (
    <div className="card overflow-hidden md:max-xl:columns-2 md:max-xl:gap-0 [&>section]:break-inside-avoid [&>section]:border-b [&>section]:border-slate-200 xl:[&>section:last-child]:border-b-0" aria-label="What changes" role="group">
      <OrdersLever session={session} customer={customer} />
      <DemandLever session={session} />
      <CargoLever session={session} />
      <PriceLever session={session} />
      <StopLever session={session} />
      <QcLever session={session} />
      <ObjectiveLever session={session} />
    </div>
  );
}
