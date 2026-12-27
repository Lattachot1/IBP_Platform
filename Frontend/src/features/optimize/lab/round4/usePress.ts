import { useEffect, useState } from 'react';

import type { PlanSession } from '../../PlanSession';
import type { Outcome } from '../useChoices';

/**
 * A choice that is pressed before it is worked out is taken as soon as it is,
 * instead of doing nothing. `about`: what is chosen; with something else to
 * choose, or another plan on screen, the press is forgotten.
 */
export function usePress<Key extends string | number>(session: PlanSession, about: string, outcome: (key: Key) => Outcome | undefined, act: (key: Key) => void) {
  const place = `${about} ${session.plan!.at}/${session.plan!.steps.length}`;
  const [state, setState] = useState<{ key: Key; place: string } | null>(null);
  const waiting = state?.place === place ? state.key : null;
  const known = waiting !== null && !!outcome(waiting);
  useEffect(() => {
    if (!known) return;
    setState(null);
    act(waiting!);
    // once, when it is known
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [known]);
  return {
    /** pressed, and still being worked out */
    waiting,
    press(key: Key) {
      if (outcome(key)) { setState(null); act(key); } else setState({ key, place });
    },
  };
}
