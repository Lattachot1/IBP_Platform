import { useEffect, useState } from 'react';

/** Something dropped does not wait longer than this for its place to be worked out. */
const PATIENCE_MS = 25000;

interface Hand {
  about: string;
  /** the day or the length it is held at */
  at: number;
  dropped: boolean;
  /** only places on this side of the present one */
  toward?: 1 | -1;
}

/** What the planner holds, or has just dropped. `about`: what it is; with something else on show, the hand is empty. */
export function useHand(about: string) {
  const [state, setState] = useState<Hand | null>(null);
  const hand = state?.about === about ? state : null;
  return {
    state,
    /** where it is held or was dropped; null: nothing in hand */
    at: hand?.at ?? null,
    dropped: !!hand?.dropped,
    toward: hand?.toward,
    /** `of`: what is held, when that has only just been chosen */
    hold: (at: number, of = about) => setState({ about: of, at, dropped: false }),
    drop: (at: number, { of = about, toward }: { of?: string; toward?: 1 | -1 } = {}) => setState({ about: of, at, dropped: true, toward }),
    empty: () => setState(null),
  };
}

/**
 * What was dropped goes to the place it was dropped on, or to the nearest
 * possible one, as soon as that is worked out. Returns how to find that place.
 */
export function useLanding(hand: ReturnType<typeof useHand>, { now, values, possible, onLand, onLost }: {
  now: number | null;
  values: number[];
  /** undefined: not worked out yet */
  possible: (value: number) => boolean | undefined;
  onLand: (value: number, wanted: number) => void;
  /** nobody could say where it can go */
  onLost: () => void;
}) {
  /** The possible place nearest to `at`; undefined as long as nobody knows. */
  function nearest(at: number, toward?: 1 | -1): number | undefined {
    const side = toward ? values.filter((v) => (v - (now ?? 0)) * toward > 0) : values;
    for (const v of [...side].sort((a, b) => Math.abs(a - at) - Math.abs(b - at) || a - b)) {
      if (v === now) return v;
      const can = possible(v);
      if (can === undefined) return undefined;
      if (can) return v;
    }
    return now ?? undefined;
  }
  const landing = hand.dropped ? nearest(hand.at!, hand.toward) : undefined;
  useEffect(() => {
    if (landing === undefined) return;
    hand.empty();
    onLand(landing, hand.at!);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hand.state, landing]);
  useEffect(() => {
    if (!hand.state?.dropped) return;
    const timer = window.setTimeout(() => { hand.empty(); onLost(); }, PATIENCE_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hand.state]);
  return nearest;
}
