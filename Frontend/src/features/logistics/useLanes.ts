import { useCallback, useMemo } from 'react';

import { useLoad } from '@/lib/useLoad';

import { getLanes, type Lane } from './api';

const regions = new Intl.DisplayNames(['en'], { type: 'region' });

/** 'DE' -> 'Germany' */
export function countryName(code: string | null | undefined): string {
  if (!code) return 'Unknown country';
  try {
    return regions.of(code) ?? code;
  } catch {
    return code;                // not a region code
  }
}

/** Where each ship-to code is and how long goods travel there. */
export function useLanes() {
  const { data, error, loading, reload } = useLoad(getLanes);
  const byShipTo = useMemo(() => new Map<string, Lane>((data?.lanes ?? []).map((lane) => [lane.ship_to, lane])), [data]);
  /** "Germany, Hamburg"; empty when the place is not known */
  const describe = useCallback((order: { ship_to?: string | null }) => {
    const lane = order.ship_to ? byShipTo.get(order.ship_to) : undefined;
    return lane ? [countryName(lane.country), lane.place].filter(Boolean).join(', ') : '';
  }, [byShipTo]);
  return { lanes: data, byShipTo, describe, error, loading, reload };
}
