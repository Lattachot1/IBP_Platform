import type { PairStatus } from '@/features/optimize/types';

/** One day of the plant, as the 3D picture shows it. */
export interface FactoryDay {
  /** RX1-2 and RX3-4 */
  pairs: { status: PairStatus; /** hex; of the grade it makes */ color: string | null; label: string }[];
  /** butadiene tank, 0 to 1 */
  tank: number;
  tankLabel: string;
  /** finished rubber against the highest stock of the plan, 0 to 1 */
  stock: number;
  stockLabel: string;
  /** a truck stands at the ramp */
  truckLabel: string | null;
}

/** Of the states without a grade. */
export const STATE_COLOR: Record<Exclude<PairStatus, 'prod'>, string> = { clean: '#cbd5e1', idle: '#5b7088', stop: '#e5484d' };
export const STATE_NAME: Record<PairStatus, string> = { prod: 'Producing', clean: 'Being cleaned', idle: 'Not needed', stop: 'Stopped' };
