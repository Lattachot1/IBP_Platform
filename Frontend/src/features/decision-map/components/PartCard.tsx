import { ArrowRightLeft, CheckCircle2, TriangleAlert, type LucideIcon } from 'lucide-react';

import type { Part, Tone } from '../map';
import { PARTS } from '../parts';

export const TONE: Record<Tone, { icon: LucideIcon; text: string; word: string }> = {
  better: { icon: CheckCircle2, text: 'text-emerald-700', word: 'better' },
  worse: { icon: TriangleAlert, text: 'text-rose-700', word: 'worse' },
  changed: { icon: ArrowRightLeft, text: 'text-ube-700', word: 'different' },
};

/** One part of the plan: its figure, and what the scenario does to it. */
export function PartCard({ part, isSet, selected, onSelect, className = '' }: {
  part: Part;
  /** the scenario changes this part itself */
  isSet: boolean;
  selected: boolean;
  onSelect: () => void;
  className?: string;
}) {
  const { name, icon: Icon } = PARTS[part.id];
  const tone = part.change && TONE[part.change.tone];
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={
        'relative flex min-w-0 flex-col rounded-xl border bg-white px-3 py-2.5 text-left transition-[border-color,box-shadow] hover:border-slate-400 '
        + 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ube-600 '
        + `${selected ? 'border-ube-600 ring-1 ring-ube-600' : 'border-slate-300'} ${className}`
      }
    >
      <span className="flex w-full items-center gap-1.5 text-[13px] font-medium text-slate-700">
        <Icon className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
        <span className="truncate">{name}</span>
        {isSet && <span className="ml-auto h-2 w-2 shrink-0 rounded-full bg-ube-600" title="Changed here"><span className="sr-only">, changed here</span></span>}
      </span>
      <span className="mt-0.5 block w-full truncate text-lg font-semibold leading-6 text-slate-900">
        {part.value}{part.unit && <span className="text-xs font-medium text-slate-600"> {part.unit}</span>}
      </span>
      <span className="line-clamp-2 text-xs leading-4 text-slate-600">{part.detail}</span>
      {tone && (
        <span className={`mt-auto flex w-full items-center gap-1 pt-1 text-xs font-semibold leading-4 ${tone.text}`}>
          <tone.icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /><span className="truncate">{part.change!.text}</span>
          <span className="sr-only">, {tone.word} than in the current plan</span>
        </span>
      )}
    </button>
  );
}
