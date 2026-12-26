'use client';

import { useEffect, useRef, useState } from 'react';
import { Globe2, Minus, Plus } from 'lucide-react';

import { HoverCard, useHover } from '@/components/ui/HoverCard';

import { createGlobe, type GlobeScene } from './scene';
import type { GlobePoint, GlobeRoute, GlobeShip } from './types';

export interface GlobeProps {
  home: GlobePoint;
  routes: GlobeRoute[];
  ships: GlobeShip[];
  /** country code -> share of the biggest destination */
  lit: Record<string, number>;
  selected: string | null;
  onSelect: (route: string | null) => void;
  /** what a route shows under the pointer */
  describe: (route: string) => React.ReactNode;
  label: string;
}

const CONTROL = 'flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-white transition-colors hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white';

/** A globe with the routes from one factory. Loaded without server rendering: three.js needs a browser. */
export default function Globe({ home, routes, ships, lit, selected, onSelect, describe, label }: GlobeProps) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<GlobeScene | null>(null);
  const [failed, setFailed] = useState(false);
  const { hover, show, hide } = useHover();
  const latest = useRef({ onSelect, describe });
  latest.current = { onSelect, describe };
  const litKey = JSON.stringify(lit);

  useEffect(() => {
    try {
      scene.current = createGlobe(host.current!, home, {
        onSelect: (route) => latest.current.onSelect(route),
        onHover: (route, event) => (route ? show(event, latest.current.describe(route)) : hide()),
        onLost: () => setFailed(true),
      });
    } catch {
      setFailed(true);                    // no WebGL
      return undefined;
    }
    return () => {
      scene.current?.dispose();
      scene.current = null;
    };
  }, [home, show, hide]);
  useEffect(() => scene.current?.light(JSON.parse(litKey)), [home, litKey]);
  useEffect(() => scene.current?.show(routes, ships, selected), [home, routes, ships, selected]);
  const turned = useRef(false);
  useEffect(() => {
    if (selected || turned.current) scene.current?.look(selected);
    turned.current = selected !== null;
  }, [selected]);

  if (failed) {
    return <p className="flex h-full items-center justify-center px-8 text-center text-sm text-slate-300">This browser cannot draw the globe. The tables below show the same deliveries.</p>;
  }
  return (
    <div className="relative h-full w-full">
      <div ref={host} role="img" aria-label={label} className="absolute inset-0" />
      <div className="absolute bottom-3 right-3 flex flex-col gap-1.5">
        <button type="button" className={CONTROL} aria-label="Closer" title="Closer (or Ctrl and the mouse wheel)" onClick={() => scene.current?.zoom(0.8)}><Plus className="h-4 w-4" aria-hidden="true" /></button>
        <button type="button" className={CONTROL} aria-label="Farther" title="Farther" onClick={() => scene.current?.zoom(1.25)}><Minus className="h-4 w-4" aria-hidden="true" /></button>
        <button type="button" className={CONTROL} aria-label="Show the whole globe" title="Show the whole globe" onClick={() => { onSelect(null); scene.current?.look(null); }}><Globe2 className="h-4 w-4" aria-hidden="true" /></button>
      </div>
      <HoverCard hover={hover} />
    </div>
  );
}
