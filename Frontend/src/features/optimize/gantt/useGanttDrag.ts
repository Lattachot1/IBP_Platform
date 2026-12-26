import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

import {
  campaignAt, campaignStarts, dropPosition, horizonOf, moveCampaign, moveCleaning, normalize, resizeAndShift, resizeCampaign, type Draft,
} from '../manualPlan';
import type { PlanEditor } from '../usePlanEditor';

export interface Drag {
  kind: 'resize' | 'move' | 'clean';
  /** campaign (or cleaning) being dragged, in the order now on screen */
  index: number;
  /** px between the pointer and the place the bar has snapped to */
  offset: number;
  /** the pointer in the window */
  x: number;
  y: number;
}

/** Under this many px a press is a click. */
const THRESHOLD = 4;

/** Dragging campaigns and cleanings. Every step starts from the plan as it was when the drag began. */
export function useGanttDrag({ draft, dayW, shift, editor, onSelect }: {
  draft: Draft;
  dayW: number;
  /** a campaign that changes length moves the later ones, instead of taking days from the next */
  shift: boolean;
  editor: Pick<PlanEditor, 'preview' | 'commit' | 'jump'>;
  onSelect: (campaign: number | null) => void;
}) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  function begin(event: ReactPointerEvent<HTMLElement>, kind: Drag['kind'], index: number) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const starts = campaignStarts(draft);
    let now = draft;
    let place = 0;              // what the drag has changed so far: days, or a position
    let moved = false;

    const to = (dx: number, otherMode: boolean) => {
      const days = Math.round(dx / dayW);
      if (kind === 'resize') {
        const resize = shift !== otherMode ? resizeAndShift : resizeCampaign;
        return { place: days + (otherMode ? 0.5 : 0), index, offset: 0, make: () => resize(draft, index, draft.campaigns[index].days + days) };
      }
      if (kind === 'clean') {
        const start = Math.min(horizonOf(draft) - 1, Math.max(0, draft.cleanings[index].start + days));
        const by = start - draft.cleanings[index].start;
        return { place: by, index, offset: dx - by * dayW, make: () => moveCleaning(draft, index, start, horizonOf(draft)) };
      }
      const position = dropPosition(draft, index, dx / dayW);
      const make = () => moveCampaign(draft, index, position);
      return { place: position - index, index: position, offset: dx - (campaignStarts(make())[position] - starts[index]) * dayW, make };
    };

    const onMove = (e: PointerEvent) => {
      const dx = e.clientX - startX;
      if (!moved && Math.abs(dx) < THRESHOLD) return;
      const next = to(dx, e.shiftKey);
      setDrag({ kind, index: next.index, offset: next.offset, x: e.clientX, y: e.clientY });
      if (moved && next.place === place) return;
      moved = true;
      place = next.place;
      now = next.make();
      if (kind === 'move') onSelect(next.index);
      editor.preview(now);
    };
    const onUp = (e: PointerEvent) => {
      finish();
      if (!moved) {
        if (kind !== 'clean') onSelect(index);
      } else if (place === 0) {
        editor.jump('restore');
      } else {
        const done = normalize(now);
        if (kind !== 'clean') {
          const at = kind === 'move' ? to(e.clientX - startX, false).index : index;
          onSelect(campaignAt(done, campaignStarts(now)[Math.min(at, now.campaigns.length - 1)]));
        }
        editor.commit(done);
      }
    };
    const onCancel = () => {
      finish();
      if (!moved) return;
      if (kind === 'move') onSelect(index);
      editor.jump('restore');
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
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

export type BeginDrag = ReturnType<typeof useGanttDrag>['begin'];
