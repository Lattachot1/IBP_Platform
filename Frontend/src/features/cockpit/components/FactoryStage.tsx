import { useMemo, useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';

import { DayPlayer, dayPosition } from '@/components/ui/DayPlayer';
import { gradeColor } from '@/features/optimize/grades';
import type { PairStatus } from '@/features/optimize/types';
import { CampaignStrip } from '@/features/plans/CampaignStrip';
import type { Version } from '@/features/scenarios/components/Comparison';
import type { ScenarioSession } from '@/features/scenarios/ScenarioSession';
import { deliveriesOf, tankLevels } from '@/features/scenarios/supply';
import { todayIso } from '@/lib/dates';
import { formatRounded, formatShortDay, plural } from '@/lib/format';

import { dayFacts, highestStock, type DayFacts } from '../dayFacts';
import { STATE_COLOR, STATE_NAME, type FactoryDay } from '../factory/types';

const Factory = dynamic(() => import('../factory/Factory'), { ssr: false, loading: () => <p className="flex h-full items-center justify-center text-sm text-slate-300">Loading the plant</p> });

/** The color of a product group as the 3D picture needs it: not a CSS variable. */
function groupHex(group: string): string {
  const variable = gradeColor(group).slice(4, -1);
  return getComputedStyle(document.documentElement).getPropertyValue(variable).trim() || '#4c9bef';
}

/** The pairs with the place of their first reactor. */
const PAIRS: [string, number][] = [['RX1-2', 0], ['RX3-4', 2]];
const IDLE = { status: 'idle' as const, grade: null };

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2">
      <dt className="text-slate-300">{label}</dt>
      <dd className="text-right font-medium tabular-nums text-white">{children}</dd>
    </div>
  );
}

function Mark({ color }: { color: string }) {
  return <i className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: color }} aria-hidden="true" />;
}

const stateColor = (status: PairStatus, grade: string | null) => (status === 'prod' ? gradeColor(grade ?? '') : STATE_COLOR[status]);

/** The plant on any day of a plan: what runs, what is cleaned, what leaves. */
export function FactoryStage({ session, version }: { session: ScenarioSession; version: Version }) {
  const { base, supply, perTon, scenario, words, catalog } = session;
  const { result } = version;
  const nameOf = words!.groupName;
  const today = todayIso();
  const days = useMemo(() => result.days.map((day) => day.iso), [result]);
  const [picked, setPicked] = useState<number | null>(null);
  const index = Math.min(days.length - 1, picked ?? Math.max(0, days.indexOf(today)));
  const facts = useMemo(() => dayFacts(result, index, nameOf), [result, index, nameOf]);

  const cargo = version.id === 'current' ? null : scenario.cargo;
  const levels = useMemo(() => (supply ? tankLevels(result, perTon, deliveriesOf(supply, cargo)) : []), [result, perTon, supply, cargo]);
  const fullTank = useMemo(() => (supply ? Math.max(1, ...tankLevels(base!.result, perTon, deliveriesOf(supply, null))) : 1), [base, perTon, supply]);
  const fullStock = useMemo(() => Math.max(1, highestStock(base!.result)), [base]);

  const picture = useMemo((): FactoryDay => ({
    pairs: PAIRS.map(([pair, first]) => {
      const { status, grade } = facts.reactors[first] ?? IDLE;
      return { status, color: grade ? groupHex(grade) : null, label: `${pair} ${status === 'prod' ? nameOf(grade ?? '') : STATE_NAME[status].toLowerCase()}` };
    }),
    tank: (levels[index] ?? 0) / fullTank,
    tankLabel: `Butadiene ${formatRounded(levels[index] ?? 0)} t (example)`,
    stock: facts.stock / fullStock,
    stockLabel: `Stock ${formatRounded(facts.stock)} t`,
    truckLabel: facts.shipped >= 0.5 ? `Shipped ${formatRounded(facts.shipped)} t` : null,
  }), [facts, levels, index, fullTank, fullStock, nameOf]);

  const cells = `${-50 / Math.max(1, days.length - 1)}%`;
  return (
    <section aria-label="The plant" className="overflow-hidden rounded-xl bg-[#0a2036] text-white">
      <p className="border-b border-white/10 px-5 py-3.5 text-sm text-slate-200"><span className="font-semibold text-white">{formatShortDay(facts.iso)}{facts.iso === today && ', today'}:</span> {summary(facts, nameOf)}</p>
      <div className="grid lg:grid-cols-[minmax(0,1fr)_288px]">
        <div className="h-[300px] sm:h-[clamp(300px,38vh,440px)]">
          <Factory day={picture} label={`Sketch of the plant on ${formatShortDay(facts.iso)}: ${picture.pairs.map((pair) => pair.label).join(', ')}`} />
        </div>
        <dl className="divide-y divide-white/10 border-t border-white/10 px-5 py-3 text-[13px] max-lg:order-last lg:border-l lg:border-t-0">
          <Fact label="Output">{facts.running.length ? facts.running.map((part) => <span key={part.grade} className="block"><Mark color={gradeColor(part.grade)} />{nameOf(part.grade)}, {formatRounded(part.tons)} t</span>) : 'none'}</Fact>
          {PAIRS.map(([pair, first]) => {
            const { status, grade } = facts.reactors[first] ?? IDLE;
            return <Fact key={pair} label={pair}><Mark color={stateColor(status, grade)} />{STATE_NAME[status]}</Fact>;
          })}
          <Fact label="Released by quality control">{formatRounded(facts.released)} t</Fact>
          <Fact label="Orders loading">
            {facts.toLoad.orders ? `${formatRounded(facts.toLoad.orders)}, ${formatRounded(facts.toLoad.tons)} t` : 'none'}
            {facts.toLoad.late > 0 && <span className="block text-xs font-normal text-[#ffb48f]">{formatRounded(facts.toLoad.late)} not ready</span>}
          </Fact>
          <Fact label="Stock in the evening">{formatRounded(facts.stock)} t</Fact>
          <Fact label="Next">{facts.next.length ? facts.next.map((text) => <span key={text} className="block font-normal">{text}</span>) : 'nothing changes any more'}</Fact>
        </dl>
        <div className="border-t border-white/10 px-5 pb-4 pt-4 lg:col-span-2">
          <DayPlayer days={days} value={index} onChange={setPicked} label="Day" today={today} stepMs={420} dark>
            <div className="relative mb-2" style={{ marginLeft: cells, marginRight: cells }}>
              <CampaignStrip result={result} grades={catalog?.groups ?? result.grades} />
            </div>
            <span className="pointer-events-none absolute -inset-y-0.5 w-0.5 -translate-x-1/2 rounded bg-white" style={{ left: dayPosition(index, days.length) }} aria-hidden="true" />
          </DayPlayer>
        </div>
      </div>
    </section>
  );
}

function summary(facts: DayFacts, nameOf: (group: string) => string): string {
  const cleaned = PAIRS.filter(([, first]) => facts.reactors[first]?.status === 'clean').map(([pair]) => pair);
  const parts = [facts.running.length ? `${facts.running.map((part) => nameOf(part.grade)).join(', then ')} is running` : facts.reactors.some((r) => r.status === 'stop') ? 'the plant stands still' : 'nothing is running'];
  if (cleaned.length) parts.push(`${cleaned.join(' and ')} ${cleaned.length === 1 ? 'is' : 'are'} being cleaned`);
  if (facts.toLoad.orders) parts.push(`${plural(facts.toLoad.orders, 'order')} to load`);
  return `${parts.join(', ')}.`;
}
