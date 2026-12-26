import { useId, type ReactNode } from 'react';

interface Option<T extends string> {
  id: T;
  label: ReactNode;
  hint?: string;
  disabled?: boolean;
}

/** A choice of a few, all of them visible. */
export function Segmented<T extends string>({ label, options, value, onChange, showLabel = false }: {
  label: string;
  options: readonly Option<T>[];
  value: T;
  onChange: (id: T) => void;
  showLabel?: boolean;
}) {
  const name = useId();
  return (
    <fieldset className="min-w-0">
      <legend className={showLabel ? 'mb-1 text-xs text-slate-600' : 'sr-only'}>{label}</legend>
      <div className="inline-flex max-w-full flex-wrap gap-0.5 rounded-lg bg-slate-100 p-0.5">
        {options.map((option) => (
          <label
            key={option.id}
            title={option.hint}
            className={
              'cursor-pointer whitespace-nowrap rounded-md px-3 py-1.5 text-[13px] font-medium leading-5 transition-colors '
              + 'has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ube-600 '
              + (option.disabled ? 'cursor-not-allowed opacity-50 ' : '')
              + (option.id === value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900')
            }
          >
            <input
              type="radio"
              className="sr-only"
              name={name}
              value={option.id}
              checked={option.id === value}
              disabled={option.disabled}
              onChange={() => onChange(option.id)}
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
