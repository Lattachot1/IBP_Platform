import { ArrowDownRight, ArrowUpRight, CalendarCheck2, CircleDollarSign, Microscope, PackagePlus, PowerOff, Ship, TrendingUp, type LucideIcon } from 'lucide-react';

import { VERDICT_TEXT } from '@/components/ui/Delta';
import { figuresOf } from '@/features/plans/figures';
import { formatRounded } from '@/lib/format';

import { effectText, type Effect } from '../effects';
import { AS_PLANNED, sameScenario, type Preset, type PresetId, type Scenario } from '../scenario';
import type { ScenarioSession, WhatIf } from '../ScenarioSession';

const ICON: Record<PresetId, LucideIcon> = {
  cargo: Ship, stop: PowerOff, demand: TrendingUp, price: CircleDollarSign, order: PackagePlus, qc: Microscope,
};

function EffectLine({ effects }: { effects: Effect[] | null }) {
  if (!effects) return <span className="text-slate-400">Working it out</span>;
  if (!effects.length) return <span className="text-slate-700">As many orders on time</span>;
  const Icon = effects[0].verdict === 'worse' ? ArrowDownRight : ArrowUpRight;
  return (
    <span className={`inline-flex items-start gap-1 ${VERDICT_TEXT[effects[0].verdict]}`}>
      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {effectText(effects, 2)}
    </span>
  );
}

function Card({ icon: Icon, title, detail, selected, onPick, children }: {
  icon: LucideIcon; title: string; detail: string; selected: boolean; onPick: () => void; children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onPick}
      className={
        'flex min-w-0 flex-col rounded-xl border bg-white px-3 py-3 text-left transition-colors focus-visible:outline focus-visible:outline-2 '
        + 'focus-visible:outline-offset-2 focus-visible:outline-ube-600 '
        + (selected ? 'border-ube-600 ring-1 ring-ube-600' : 'border-slate-200 hover:border-slate-400')
      }
    >
      <span className="flex items-center gap-2 text-sm font-semibold text-slate-900"><Icon className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />{title}</span>
      <span className="mt-1 text-xs leading-4 text-slate-600">{detail}</span>
      <span className="mt-auto pt-2 text-xs font-medium leading-4">{children}</span>
    </button>
  );
}

/** Ready-made questions, each with what it does to the plan when nobody reacts. */
export function ScenarioCards({ session, presets, effects }: { session: ScenarioSession; presets: Preset[]; effects: WhatIf[] }) {
  const { base, scenario, setScenario } = session;
  const figures = figuresOf(base!.result, null);
  const pick = (next: Scenario) => setScenario({ ...next, objective: scenario.objective });
  return (
    <section aria-label="Ready-made scenarios" className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
      <Card icon={CalendarCheck2} title="As planned" detail={base!.plan.name} selected={!session.isActive} onPick={() => pick(AS_PLANNED)}>
        <span className="text-slate-700">{formatRounded(figures.onTime)} of {formatRounded(figures.orders)} orders on time</span>
      </Card>
      {presets.map((preset, i) => (
        <Card key={preset.id} icon={ICON[preset.id]} title={preset.title} detail={preset.detail} selected={sameScenario(preset.scenario, scenario)} onPick={() => pick(preset.scenario)}>
          <EffectLine effects={effects[i]?.effects ?? null} />
        </Card>
      ))}
    </section>
  );
}
