import { useState } from 'react';

import { setLength } from '../designs/productView';
import type { Focus } from '../designs/useFocus';
import { campaignStarts, resizeAndShift, type Draft, type Pair } from '../manualPlan';

/** The run of a product to look at first: the one that is on or comes next, else its last one. */
export function firstRunOf(draft: Draft, group: string, today: number | null): number | null {
  const starts = campaignStarts(draft);
  const mine = draft.campaigns.flatMap((c, i) => (c.grade === group ? [i] : []));
  return mine.find((i) => starts[i] + draft.campaigns[i].days > (today ?? 0)) ?? mine[mine.length - 1] ?? null;
}

/** A new length for a run. `shift`: the later runs move along; else the next run gives or takes the days. */
export const withLength = (draft: Draft, index: number, days: number, shift: boolean): Draft =>
  (shift && index < draft.campaigns.length - 1 ? resizeAndShift : setLength)(draft, index, days);

/** What the page is about: a run, a product, or a cleaning. */
export function usePick(focus: Focus, draft: Draft | undefined, today: number | null) {
  const [cleaning, setCleaning] = useState<{ pair: Pair; nth: number } | null>(null);
  const [shift, setShift] = useState(false);
  /** choosing a run or a product ends the look at a cleaning */
  const leaving = <A extends unknown[]>(act: (...args: A) => void) => (...args: A) => { setCleaning(null); act(...args); };
  return {
    ...focus,
    show: leaving(focus.show),
    selectRun: leaving(focus.selectRun),
    selectGroup: leaving((group: string) => focus.show(draft ? firstRunOf(draft, group, today) : null, group)),
    change: leaving(focus.change),
    onKey: leaving(focus.onKey),
    /** `nth` counts the cleanings of the pair from the start of the plan */
    cleaning,
    selectCleaning: (pair: Pair, nth: number) => setCleaning({ pair, nth }),
    shift,
    setShift,
  };
}

export type Pick = ReturnType<typeof usePick>;
