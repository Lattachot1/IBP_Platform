import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

import type { Drag } from '../gantt/useGanttDrag';
import { campaignAt, campaignStarts, horizonOf, moveCleaning, normalize, resizeAndShift, resizeCampaign, type Draft } from '../manualPlan';
import type { PlanEditor } from '../usePlanEditor';
import { dragRun } from './board';

export interface BoardDrag extends Drag {
  /** the row a moved run is over */
  grade: string | null;
  /** what to draw meanwhile: in the checked plan, neighbours of one product are already one run */
  draft: Draft;
}

export type Grip =
  | { kind: 'move'; index: number }
  /** the edge between run `edge` and the next one; `index` is the run in hand */
  | { kind: 'resize'; index: number; edge: number }
  | { kind: 'clean'; index: number };

const THRESHOLD = 4;

/** Drag a run sideways to other days, up or down to another product, its edges to another length; and drag cleanings. */
export function useBoardDrag({ draft, dayW, editor, shift = false, rowAt, onClick, onStart, onDrop }: {
  draft: Draft;
  dayW: number;
  editor: Pick<PlanEditor, 'preview' | 'commit' | 'jump'>;
  /** a run that changes length moves the later ones, instead of taking days from the next */
  shift?: boolean;
  /** the product a run comes to when it is moved up or down by so many px */
  rowAt: (grade: string, dy: number) => string;
  onClick: (grip: Grip) => void;
  onStart: (grip: Grip) => void;
  /** the run now covers this day */
  onDrop: (draft: Draft, campaign: number) => void;
}) {
  const [drag, setDrag] = useState<BoardDrag | null>(null);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  function begin(event: ReactPointerEvent<HTMLElement>, grip: Grip) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const [startX, startY] = [event.clientX, event.clientY];
    const starts = campaignStarts(draft);
    const own = grip.kind === 'clean' ? '' : draft.campaigns[grip.index].grade;
    let moved = false;
    let now = draft;
    let at = grip.index;
    let place = '';

    const to = (e: PointerEvent) => {
      const dx = e.clientX - startX;
      const days = Math.round(dx / dayW);
      if (grip.kind === 'resize') {
        const next = (shift ? resizeAndShift : resizeCampaign)(draft, grip.edge, draft.campaigns[grip.edge].days + days);
        return { next, index: grip.index, offset: 0, grade: own };
      }
      if (grip.kind === 'clean') {
        const next = moveCleaning(draft, grip.index, draft.cleanings[grip.index].start + days, horizonOf(draft));
        return { next, index: grip.index, offset: dx - (next.cleanings[grip.index].start - draft.cleanings[grip.index].start) * dayW, grade: null };
      }
      const grade = rowAt(own, e.clientY - startY);
      const { draft: next, index } = dragRun(draft, grip.index, dx / dayW, grade);
      return { next, index, offset: dx - (campaignStarts(next)[index] - starts[grip.index]) * dayW, grade };
    };
    const same = JSON.stringify([draft.campaigns, draft.cleanings]);

    const onMove = (e: PointerEvent) => {
      if (!moved && Math.hypot(e.clientX - startX, e.clientY - startY) < THRESHOLD) return;
      if (!moved) onStart(grip);
      moved = true;
      const step = to(e);
      setDrag({ kind: grip.kind, index: step.index, offset: step.offset, x: e.clientX, y: e.clientY, grade: step.grade, draft: step.next });
      const key = JSON.stringify([step.next.campaigns, step.next.cleanings]);
      if (key === place) return;
      place = key;
      now = step.next;
      at = step.index;
      editor.preview(now);
    };
    const onUp = () => {
      finish();
      if (!moved) onClick(grip);
      else if (place === same) editor.jump('restore');
      else {
        const done = normalize(now);
        if (grip.kind !== 'clean') onDrop(done, campaignAt(done, campaignStarts(now)[at]));
        editor.commit(done);
      }
    };
    const onCancel = () => {
      finish();
      if (moved) editor.jump('restore');
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancel(); };
    function finish() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey);
      stop.current = null;
      setDrag(null);
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey);
    stop.current = finish;
  }

  return { drag, begin };
}
