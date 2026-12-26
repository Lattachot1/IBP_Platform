/** GET /api/v1/shipping/lanes: where the ship-to codes are and how long goods travel. */

import { getJson } from '@/lib/apiClient';

export interface Lane {
  ship_to: string;
  country: string | null;
  place: string | null;
  incoterm: string | null;
  shipments: number;
  tons: number;
  last_month: string;
  /** usual days at sea; null for deliveries by truck in the home country */
  transit_days: number | null;
  /** nine of ten shipments arrive within this */
  transit_slow_days: number | null;
  freight_usd_t: number | null;
}

export interface ShippingLanes {
  /** country of the factory */
  home: string;
  /** last month of the billing extract, and the months it was read for */
  through: string;
  months: number;
  /** days between loading at the factory and sailing */
  port: { days: number; slow_days: number; shipments: number } | null;
  lanes: Lane[];
}

export const getLanes = () => getJson<ShippingLanes>('/api/v1/shipping/lanes');
