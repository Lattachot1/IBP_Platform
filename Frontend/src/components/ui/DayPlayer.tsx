import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pause, Play } from 'lucide-react';

import { formatDay, formatMonth } from '@/lib/format';

/** Position of a day on the line, for what is drawn above it. */
export const dayPosition = (index: number, days: number) => `${(index / Math.max(1, days - 1)) * 100}%`;

/** One day of a period, picked on a line or played one after the other. */
export function DayPlayer({ days, value, onChange, label, today, stepMs = 260, dark = false, children }: {
  /** ISO days, one after the other */
  days: string[];
  /** index of the day shown */
  value: number;
  onChange: (index: number) => void;
  label: string;
  /** ISO day marked as today, when it is one of them */
  today?: string;
  stepMs?: number;
  dark?: boolean;
  /** drawn above the line, as wide as the days */
  children?: ReactNode;
}) {
  const [playing, setPlaying] = useState(false);
  const last = days.length - 1;
  const latest = useRef({ value, onChange });
  latest.current = { value, onChange };

  useEffect(() => {
    if (!playing) return undefined;
    const timer = setInterval(() => {
      if (latest.current.value >= last) setPlaying(false);
      else latest.current.onChange(latest.current.value + 1);
    }, stepMs);
    return () => clearInterval(timer);
  }, [playing, last, stepMs]);

  function toggle() {
    if (!playing && value >= last) onChange(0);
    setPlaying(!playing);
  }

  const todayIndex = today ? days.indexOf(today) : -1;
  const share = last > 0 ? (value / last) * 100 : 0;
  const tone = dark
    ? { text: 'text-white', soft: 'text-slate-300', done: '#4c9bef', rest: 'rgb(255 255 255 / 0.2)', button: 'bg-white/10 text-white hover:bg-white/20 focus-visible:outline-white' }
    : { text: 'text-slate-900', soft: 'text-slate-600', done: '#0052a3', rest: '#e2e8f0', button: 'bg-ube-600 text-white hover:bg-ube-700 focus-visible:outline-ube-600' };
  return (
    <div className="flex items-end gap-4">
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? 'Pause' : 'Play the days'}
        title={playing ? 'Pause' : 'Play the days'}
        className={`mb-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${tone.button}`}
      >
        {playing ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="ml-0.5 h-4 w-4" aria-hidden="true" />}
      </button>
      <div className="min-w-0 flex-1">
        <div className="mb-1 flex items-baseline justify-between gap-3">
          <span className={`text-sm font-semibold tabular-nums ${tone.text}`}>{days[value] && formatDay(days[value])}</span>
          {todayIndex >= 0 && todayIndex !== value && (
            <button type="button" className={`text-xs underline underline-offset-2 ${tone.soft}`} onClick={() => { setPlaying(false); onChange(todayIndex); }}>Go to today</button>
          )}
        </div>
        {/* the middle of the handle is on the day: 8 px from both ends */}
        <div className="relative mx-2">
          {children}
          {todayIndex >= 0 && <span className={`absolute inset-y-0 w-px ${dark ? 'bg-white/50' : 'bg-slate-400'}`} style={{ left: dayPosition(todayIndex, days.length) }} title="Today" aria-hidden="true" />}
        </div>
        <input
          type="range" min={0} max={last} step={1} value={value} aria-label={label} aria-valuetext={days[value] && formatDay(days[value])}
          onChange={(event) => { setPlaying(false); onChange(Number(event.target.value)); }}
          className="slider block"
          style={{ background: `linear-gradient(to right, ${tone.done} ${share}%, ${tone.rest} ${share}%)` }}
        />
        <div className={`relative mx-2 mt-1.5 h-4 overflow-hidden text-[11px] leading-4 ${tone.soft}`} aria-hidden="true">
          {days.map((day, i) => ((day.endsWith('-01') || (i === 0 && Number(day.slice(8)) < 22)) && i < days.length - 8
            ? <span key={day} className="absolute whitespace-nowrap" style={{ left: dayPosition(i, days.length) }}>{formatMonth(day)}</span> : null))}
        </div>
      </div>
    </div>
  );
}
