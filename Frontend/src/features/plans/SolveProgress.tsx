import { useEffect, useState } from 'react';
import { X } from 'lucide-react';

/** How far a running solve is. It ends early when no better plan is left to find. */
export function SolveProgress({ since, limitS, onStop }: { since: number; limitS: number; onStop: () => void }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.round((now - since) / 1000));
  return (
    <div className="flex min-w-64 flex-1 items-center gap-3" role="status">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200">
        <div className="h-full rounded-full bg-ube-600 transition-[width] duration-500" style={{ width: `${Math.min(100, (seconds / limitS) * 100)}%` }} />
      </div>
      <span className="whitespace-nowrap text-sm tabular-nums text-slate-700">Planning, {seconds} of at most {limitS} s</span>
      <button type="button" className="icon-btn" onClick={onStop} aria-label="Stop waiting for the plan" title="Stop waiting for the plan"><X className="h-4 w-4" /></button>
    </div>
  );
}
