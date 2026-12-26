import { useEffect, useRef, useState, type ReactNode } from 'react';

/** The panel beside the plan. On a low screen it moves with the page until its last button can be seen; then it stays in sight. */
export function Aside({ children }: { children: ReactNode }) {
  const box = useRef<HTMLElement>(null);
  const [height, setHeight] = useState(0);
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setHeight(box.current?.offsetHeight ?? 0));
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);
  return (
    <aside ref={box} aria-label="Details" className="card min-w-0 overflow-hidden xl:sticky xl:col-start-2 xl:row-span-2 xl:row-start-1" style={{ top: `min(1rem, calc(100vh - ${height}px - 1rem))` }}>
      {children}
    </aside>
  );
}
