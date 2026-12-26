'use client';

import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

export interface Hover {
  x: number;
  y: number;
  content: ReactNode;
  /** beside an edge at `x`, on its left, instead of beside the pointer */
  beside?: boolean;
}

/** Details beside the pointer: `show(event, content)` on move, `hide()` on leave. */
export function useHover() {
  const [hover, setHover] = useState<Hover | null>(null);
  const show = useCallback((event: { clientX: number; clientY: number; beside?: boolean }, content: ReactNode) => {
    setHover({ x: event.clientX, y: event.clientY, content, beside: event.beside });
  }, []);
  const hide = useCallback(() => setHover(null), []);
  return { hover, show, hide };
}

const GAP = 14;

export function HoverCard({ hover, above = false }: {
  hover: Hover | null;
  /** over the pointer where it fits, so what is under it stays in view */
  above?: boolean;
}) {
  const card = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState({ left: 0, top: 0 });

  useLayoutEffect(() => {
    if (!hover || !card.current) return;
    const { width, height } = card.current.getBoundingClientRect();
    if (hover.beside) {
      setPlace({ left: Math.max(8, hover.x - GAP - width), top: Math.max(8, Math.min(window.innerHeight - 8 - height, hover.y - height / 2)) });
      return;
    }
    const right = hover.x + GAP + width <= window.innerWidth - 8;
    const fitsBelow = hover.y + GAP + height <= window.innerHeight - 8;
    const below = above ? hover.y - GAP - height < 8 : fitsBelow;
    setPlace({
      left: Math.max(8, right ? hover.x + GAP : hover.x - GAP - width),
      top: Math.max(8, below ? hover.y + GAP : hover.y - GAP - height),
    });
  }, [hover, above]);

  if (!hover) return null;
  return (
    <div
      ref={card}
      role="tooltip"
      style={place}
      className="pointer-events-none fixed z-50 max-w-[320px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs leading-5 text-slate-700 shadow-lg"
    >
      {hover.content}
    </div>
  );
}
