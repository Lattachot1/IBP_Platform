'use client';

import { useEffect, useRef, useState } from 'react';
import { Box, Layers3 } from 'lucide-react';

import { createFactory, type FactoryScene, type FactoryView } from './scene';
import type { FactoryDay } from './types';

/** The plant on one day. Loaded without server rendering: three.js needs a browser. */
export default function Factory({ day, label }: { day: FactoryDay; label: string }) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<FactoryScene | null>(null);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState<FactoryView>('side');

  useEffect(() => {
    try {
      scene.current = createFactory(host.current!, () => setFailed(true));
    } catch {
      setFailed(true);                    // no WebGL
      return undefined;
    }
    return () => {
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);
  useEffect(() => scene.current?.show(day), [day]);

  function turn(next: FactoryView) {
    setView(next);
    scene.current?.look(next);
  }

  if (failed) {
    return <p className="flex h-full items-center justify-center px-8 text-center text-sm text-slate-300">This browser cannot draw the plant in 3D. The figures beside it show the same day.</p>;
  }
  const other = view === 'side' ? 'above' : 'side';
  return (
    <div className="relative h-full w-full">
      <div ref={host} role="img" aria-label={label} className="absolute inset-0" />
      <button
        type="button"
        className="absolute bottom-3 right-3 flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-white transition-colors hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
        aria-label={other === 'above' ? 'Look from above' : 'Look from the side'}
        title={other === 'above' ? 'Look from above' : 'Look from the side'}
        onClick={() => turn(other)}
      >
        {other === 'above' ? <Layers3 className="h-4 w-4" aria-hidden="true" /> : <Box className="h-4 w-4" aria-hidden="true" />}
      </button>
    </div>
  );
}
