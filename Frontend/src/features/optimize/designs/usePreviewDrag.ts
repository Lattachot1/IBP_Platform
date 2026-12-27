import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

import { campaignAt, campaignStarts, normalize, type Draft } from '../manualPlan';
import type { PlanEditor } from '../usePlanEditor';

export interface PreviewStep {
  draft: Draft;
  /** the run in hand, in this draft */
  index: number;
}

/** A drag that changes the plan at every step: checked while it goes on, kept when it ends, dropped with Escape. */
export function usePreviewDrag<T>({ draft, editor, onDrop }: {
  draft: Draft;
  editor: Pick<PlanEditor, 'preview' | 'commit' | 'jump'>;
  onDrop: (done: Draft, campaign: number) => void;
}) {
  const [held, setHeld] = useState<{ what: T; draft: Draft; index: number; x: number; y: number; dx: number; dy: number } | null>(null);
  // `held.draft` is what to draw meanwhile: in the checked plan, neighbours of one product are already one run
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  function begin(event: ReactPointerEvent<Element>, what: T, index: number, step: (e: PointerEvent, dx: number, dy: number) => PreviewStep, onClick?: () => void) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const [x0, y0] = [event.clientX, event.clientY];
    const keyOf = (d: Draft) => JSON.stringify([d.campaigns, d.cleanings]);
    const same = keyOf(draft);
    let [moved, place] = [false, same];
    let now: PreviewStep = { draft, index };

    const onMove = (e: PointerEvent) => {
      const [dx, dy] = [e.clientX - x0, e.clientY - y0];
      if (!moved && Math.hypot(dx, dy) < 4) return;
      moved = true;
      const next = step(e, dx, dy);
      setHeld({ what, draft: next.draft, index: next.index, x: e.clientX, y: e.clientY, dx, dy });
      const key = keyOf(next.draft);
      if (key === place) return;
      place = key;
      now = next;
      editor.preview(next.draft);
    };
    const onUp = () => {
      finish();
      if (!moved) onClick?.();
      else if (place === same) editor.jump('restore');
      else {
        const done = normalize(now.draft);
        onDrop(done, campaignAt(done, campaignStarts(now.draft)[now.index]));
        editor.commit(done);
      }
    };
    const onCancel = () => { finish(); if (moved) editor.jump('restore'); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancel(); };
    function finish() {
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey);
      stop.current = null;
      setHeld(null);
    }
    // before the elements under the pointer: a bar with a tip keeps the event to itself
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey);
    stop.current = finish;
  }
  return { held, begin };
}
