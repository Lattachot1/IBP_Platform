import { useLoad } from '@/lib/useLoad';

import { getEconomics } from './api';

/** Butadiene and selling prices for the figures of a plan; `error` says why there are none. */
export const useEconomics = (bdChangePct = 0) => useLoad(() => getEconomics(bdChangePct), bdChangePct);
