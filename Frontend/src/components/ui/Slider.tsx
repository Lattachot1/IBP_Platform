import { useId, type ReactNode } from 'react';

/** A number set by dragging, with its value beside the label. */
export function Slider({ label, value, min, max, step = 1, onChange, format = String, hint, disabled }: {
  label: ReactNode;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  format?: (value: number) => string;
  hint?: ReactNode;
  disabled?: boolean;
}) {
  const id = useId();
  const share = ((value - min) / (max - min)) * 100;
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-3 text-[13px]">
        <label htmlFor={id} className="text-slate-700">{label}</label>
        <output htmlFor={id} className="whitespace-nowrap font-semibold tabular-nums text-slate-900">{format(value)}</output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-valuetext={format(value)}
        onChange={(e) => onChange(Number(e.target.value))}
        className="slider mt-2"
        style={{ background: `linear-gradient(to right, #0052a3 ${share}%, #e2e8f0 ${share}%)` }}
      />
      {hint && <p className="mt-1 text-xs leading-4 text-slate-600">{hint}</p>}
    </div>
  );
}
