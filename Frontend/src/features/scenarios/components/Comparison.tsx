import type { ReactNode } from 'react';

import { VERSION } from '@/components/charts/theme';
import { Delta } from '@/components/ui/Delta';
import type { OptimizeResult } from '@/features/optimize/types';
import { FIGURES, figuresOf, type PlanFigures } from '@/features/plans/figures';
import { formatRounded } from '@/lib/format';

import type { ScenarioSession } from '../ScenarioSession';
import { Replan } from './Replan';

/** One of the plans a scenario compares. */
export interface Version {
  id: keyof typeof VERSION;
  label: string;
  color: string;
  result: OptimizeResult;
  figures: PlanFigures;
}

const LABEL = { current: 'Current plan', kept: 'Plan kept', fresh: 'New plan' };

/** The current plan; with a scenario also that plan kept as it is and, once it is made, the new plan. */
export function versionsOf({ base, kept, fresh, isActive, economics, money }: ScenarioSession): Version[] {
  if (!base || !kept) return [];
  const version = (id: Version['id'], result: OptimizeResult, which = money): Version =>
    ({ id, label: LABEL[id], color: VERSION[id], result, figures: figuresOf(result, economics, which) });
  return [
    version('current', base.result, 'base'),
    ...(isActive ? [version('kept', kept.result)] : []),
    ...(fresh ? [version('fresh', fresh.result)] : []),
  ];
}

function Heading({ color, children, note, className = '' }: { color: string; children: ReactNode; note: string; className?: string }) {
  return (
    <th scope="col" className={`w-[24%] align-bottom ${className}`}>
      <span className="flex items-center gap-2 text-sm font-semibold text-slate-900"><i className="h-2.5 w-2.5 rounded-full" style={{ background: color }} aria-hidden="true" />{children}</span>
      <span className="mt-0.5 block font-normal text-slate-600">{note}</span>
    </th>
  );
}

/** The figures of the plans side by side, each against the current plan. */
export function Comparison({ session, versions, only }: {
  session: ScenarioSession;
  versions: Version[];
  /** just these figures */
  only?: (keyof PlanFigures)[];
}) {
  const { changesPlan, base, scenario } = session;
  const [current, ...others] = versions;
  const kept = others.find((v) => v.id === 'kept');
  const fresh = others.find((v) => v.id === 'fresh');
  const rows = FIGURES.filter((f) => current.figures[f.key] !== null && (!only || only.includes(f.key)) && (f.key !== 'conflicts' || versions.some((v) => v.figures.conflicts > 0)));
  const limit = base!.plan.request.time_limit_s;
  const worthIt = changesPlan || scenario.objective !== null;
  /** a phone has room for two plans: the current one until there is a scenario, then the two answers to it */
  const onPhones = { current: kept ? 'max-sm:hidden' : '', answers: kept ? '' : 'max-sm:hidden' };

  const cell = (version: Version | undefined, key: keyof PlanFigures, format: (value: number) => string) => {
    if (!version) return null;
    const value = version.figures[key];
    return (
      <span className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-semibold text-slate-900">{value === null ? '-' : format(value)}</span>
        {key === 'onTime' && <span className="text-xs text-slate-600">of {formatRounded(version.figures.orders)}</span>}
        <Delta figure={key} before={current.figures} after={version.figures} sameText="same" />
      </span>
    );
  };

  return (
    <div className="table-scroll">
      <table className={`data-table md:min-w-[720px] ${kept ? 'min-w-[520px]' : ''}`}>
        <thead>
          <tr>
            <th scope="col" className="w-[24%] align-bottom">Figure</th>
            <Heading color={VERSION.current} note="Nothing changes" className={onPhones.current}>Current plan</Heading>
            <Heading color={VERSION.kept} note="Same schedule, nobody reacts" className={onPhones.answers}>Plan kept</Heading>
            <Heading color={VERSION.fresh} className={onPhones.answers} note={fresh?.result.kpis.status === 'Feasible (time limit)' ? `Best found in ${limit} seconds` : 'Planned again, knowing it'}>New plan</Heading>
          </tr>
        </thead>
        <tbody>
          {rows.map((figure, i) => (
            <tr key={figure.key}>
              <th scope="row" className="!border-y-0 !border-b !border-slate-100 !bg-white !text-sm !font-normal !text-slate-700" title={figure.hint}>{figure.label}</th>
              <td className={`tabular-nums ${onPhones.current}`}>{figure.format(current.figures[figure.key]!)}{figure.key === 'onTime' && <span className="ml-2 text-xs text-slate-600">of {formatRounded(current.figures.orders)}</span>}</td>
              {kept ? <td className="tabular-nums">{cell(kept, figure.key, figure.format)}</td>
                : i === 0 && <td rowSpan={rows.length} className={`align-top text-sm text-slate-600 ${onPhones.answers}`}>Pick a question above, or move a lever.</td>}
              {fresh ? <td className="tabular-nums">{cell(fresh, figure.key, figure.format)}</td> : i === 0 && (
                <td rowSpan={rows.length} className={`align-top text-sm leading-6 text-slate-600 ${onPhones.answers}`}>
                  {worthIt ? <Replan session={session} /> : session.isActive ? 'Nothing to plan again: the planner serves orders and demand, whatever the price.' : null}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
