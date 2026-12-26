import { dispOf, gradeColor } from '@/features/optimize/grades';
import type { GradeMeta } from '@/features/optimize/types';

/** A product group with its color mark; the color is the same on every page. */
export function GroupName({ group, grades, children }: { group: string; grades?: GradeMeta[]; children?: React.ReactNode }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: gradeColor(group) }} aria-hidden="true" />
      <span className="truncate">{children ?? dispOf(group, grades)}</span>
    </span>
  );
}
