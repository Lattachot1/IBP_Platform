import { useEffect, useState } from 'react';

import { listGroups } from '@/features/planning-data/api';
import type { ProductGroup } from '@/features/planning-data/types';
import { describeFailure } from '@/lib/apiClient';

import { getForecastGrid, getOrderCoverage, type OrderCoverage } from './api';
import { demandByMonth, type MonthDemand } from './demand';

const MONTHS_SHOWN = 4;

export interface Coverages {
  coverage: OrderCoverage;
  groups: ProductGroup[];
  demand: MonthDemand[];
}

/** Open orders against stock, and the demand of the coming months. */
export function useCoverage() {
  const [data, setData] = useState<Coverages | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [coverage, groups] = await Promise.all([getOrderCoverage(), listGroups()]);
        const cells = await getForecastGrid(coverage.start_date.slice(0, 7), MONTHS_SHOWN);
        if (alive) setData({ coverage, groups, demand: demandByMonth(cells) });
      } catch (err) {
        if (alive) setError(describeFailure(err));
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  return { data, error };
}
