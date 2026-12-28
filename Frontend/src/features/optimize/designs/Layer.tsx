import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { X } from 'lucide-react';

export interface Anchor {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Px in the window. A card above its anchor hangs from its lower edge, so it grows away from it. */
type Place = { left: number; top: number } | { left: number; bottom: number };

const GAP = 12;
const EDGE = 12;

/**
 * A card over the board, beside what was clicked. It stays on the screen while the
 * plan under it changes, and can be moved by its head. On a phone it is a sheet at the bottom.
 */
export function Layer({ anchor, name, label, width, head, children, onClose, onKey }: {
  anchor: Anchor;
  /** a new name puts the card beside its new anchor */
  name: string;
  label: string;
  width: number;
  head: ReactNode;
  children: ReactNode;
  onClose: () => void;
  onKey?: (event: KeyboardEvent<HTMLElement>) => void;
}) {
  const card = useRef<HTMLElement>(null);
  const [place, setPlace] = useState<Place | null>(null);
  /** put somewhere by hand: it stays there for whatever is clicked next */
  const [moved, setMoved] = useState(false);

  useLayoutEffect(() => {
    if (moved || !card.current) return;
    const { width: w, height: h } = card.current.getBoundingClientRect();
    const [W, H] = [window.innerWidth, window.innerHeight];
    const left = Math.max(EDGE, Math.min(anchor.left, W - EDGE - w));
    if (anchor.bottom + GAP + h <= H - EDGE) setPlace({ left, top: anchor.bottom + GAP });
    else if (anchor.top - GAP - h >= EDGE) setPlace({ left, bottom: H - anchor.top + GAP });
    else {
      // no room over or under it: beside it
      const beside = anchor.right + GAP + w <= W - EDGE ? anchor.right + GAP : anchor.left - GAP - w >= EDGE ? anchor.left - GAP - w : left;
      setPlace({ left: beside, top: Math.max(EDGE, Math.min(anchor.top, H - EDGE - h)) });
    }
    // only when something else is opened, not with every edit
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, moved]);

  // a card that grows, because something in it was still being worked out, stays on the screen
  useEffect(() => {
    if (moved || !card.current || typeof ResizeObserver === 'undefined') return;
    const box = card.current;
    const watch = new ResizeObserver(() => {
      const { offsetTop: top, offsetHeight: h } = box;
      const lowest = window.innerHeight - EDGE - h;
      if (top < EDGE || top > lowest) setPlace((now) => now && { left: now.left, top: Math.max(EDGE, top < EDGE ? EDGE : lowest) });
    });
    watch.observe(box);
    return () => watch.disconnect();
  }, [moved]);

  // the arrow keys work on what the card is about
  useEffect(() => card.current?.focus({ preventScroll: true }), [name]);
  useEffect(() => {
    const onEscape = (event: globalThis.KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, [onClose]);

  function grab(event: PointerEvent<HTMLElement>) {
    if (event.button !== 0 || (event.target as HTMLElement).closest('button, select') || !card.current) return;
    event.preventDefault();
    const box = card.current.getBoundingClientRect();
    const [dx, dy] = [event.clientX - box.left, event.clientY - box.top];
    const onMove = (e: globalThis.PointerEvent) => {
      setMoved(true);
      setPlace({
        left: Math.max(EDGE - box.width / 2, Math.min(window.innerWidth - box.width / 2, e.clientX - dx)),
        top: Math.max(0, Math.min(window.innerHeight - 48, e.clientY - dy)),
      });
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }

  return (
    <section
      ref={card}
      role="dialog"
      aria-label={label}
      tabIndex={-1}
      onKeyDown={(event) => { if (event.target === card.current) onKey?.(event); }}
      className="layer fixed z-40 flex max-h-[calc(100vh-24px)] flex-col overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-[0_24px_60px_rgba(15,23,42,0.28)] outline-none"
      style={{ width, ...(place ?? { left: 0, top: 0, visibility: 'hidden' as const }) }}
    >
      <header className="flex cursor-move touch-none items-center gap-3 border-b border-slate-200 bg-slate-50 px-4 py-2" onPointerDown={grab}>
        <div className="min-w-0 flex-1">{head}</div>
        <button type="button" className="icon-btn border-transparent bg-transparent" aria-label="Close" title="Close (Esc)" onClick={onClose}><X className="h-4 w-4" /></button>
      </header>
      <div className="min-h-0 overflow-y-auto px-4 py-3">{children}</div>
    </section>
  );
}
