import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';

import { compareFigure, figureInfo, type PlanFigures, type Verdict } from '@/features/plans/figures';

export const VERDICT_TEXT: Record<Verdict, string> = {
  better: 'text-emerald-700',
  worse: 'text-rose-700',
  same: 'text-slate-500',
};
const VERDICT_WORD: Record<Verdict, string> = { better: 'better', worse: 'worse', same: 'no change' };

/** How a figure differs between two plans; the color says whether that is good. */
export function Delta({ figure, before, after, sameText = 'no change', className = '' }: {
  figure: keyof PlanFigures;
  before: PlanFigures;
  after: PlanFigures;
  sameText?: string;
  className?: string;
}) {
  const info = figureInfo(figure);
  const change = compareFigure(info, before, after);
  if (!change) return null;
  const { difference, verdict } = change;
  const Icon = verdict === 'same' ? Minus : difference > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium tabular-nums ${VERDICT_TEXT[verdict]} ${className}`}>
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {verdict === 'same' ? sameText : info.change(difference)}
      {verdict !== 'same' && <span className="sr-only">, {VERDICT_WORD[verdict]}</span>}
    </span>
  );
}
