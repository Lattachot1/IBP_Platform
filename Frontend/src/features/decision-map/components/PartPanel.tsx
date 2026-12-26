import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';

import { GroupName } from '@/components/ui/GroupName';
import { CampaignStrip, StripAxis, stripNote } from '@/features/plans/CampaignStrip';
import { countryName } from '@/features/logistics/useLanes';
import type { PlannedOrder } from '@/features/optimize/types';
import { CargoLever } from '@/features/scenarios/components/levers/CargoLever';
import { DemandLever } from '@/features/scenarios/components/levers/DemandLever';
import { ObjectiveLever } from '@/features/scenarios/components/levers/ObjectiveLever';
import { OrdersLever } from '@/features/scenarios/components/levers/OrdersLever';
import { PriceLever } from '@/features/scenarios/components/levers/PriceLever';
import { QcLever } from '@/features/scenarios/components/levers/QcLever';
import { StopLever } from '@/features/scenarios/components/levers/StopLever';
import { VoyageLever } from '@/features/scenarios/components/levers/VoyageLever';
import { Replan } from '@/features/scenarios/components/Replan';
import type { ScenarioSession } from '@/features/scenarios/ScenarioSession';

import { factsOf, followersOf, rulesInWords, type Fact } from '../facts';
import { LINKS, type PartId, type Picture, type Setting } from '../map';
import { PARTS } from '../parts';

function Rows({ rows }: { rows: Fact[] }) {
  return (
    <dl className="divide-y divide-slate-100 text-[13px]">
      {rows.map((row) => (
        <div key={`${row.label} ${row.value}`} className="flex items-baseline justify-between gap-4 py-1.5">
          <dt className="min-w-0 text-slate-600">{row.group ? <GroupName group={row.group}>{row.label}</GroupName> : row.label}</dt>
          <dd className="text-right tabular-nums text-slate-900">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** What the part needs, or who needs it. */
function Neighbours({ title, items, onSelect }: { title: string; items: { part: PartId; what: string }[]; onSelect: (part: PartId) => void }) {
  if (!items.length) return null;
  return (
    <div>
      <h3 className="text-[13px] font-semibold text-slate-900">{title}</h3>
      <ul className="mt-1 space-y-1.5 text-[13px] leading-5 text-slate-600">
        {items.map(({ part, what }) => (
          <li key={part}><button type="button" className="link" onClick={() => onSelect(part)}>{PARTS[part].name}</button>: {what.charAt(0).toLowerCase() + what.slice(1)}</li>
        ))}
      </ul>
    </div>
  );
}

/** What stands behind a part of the map, and the lever that changes it. */
export function PartPanel({ id, session, shown, setting, countries, customer, onSelect }: {
  id: PartId;
  session: ScenarioSession;
  shown: Picture;
  setting: Setting;
  /** countries with a sea voyage */
  countries: { code: string; name: string; tons: number }[];
  customer?: (order: PlannedOrder) => string;
  onSelect: (part: PartId) => void;
}) {
  const { name, about, basis, page, icon: Icon } = PARTS[id];
  const { catalog, words, scenario, changesPlan } = session;
  const facts = factsOf(id, shown, setting, countryName);
  const nameOf = words!.groupName;

  const lever: Partial<Record<PartId, ReactNode>> = {
    demand: <DemandLever session={session} />,
    supply: <CargoLever session={session} />,
    price: <PriceLever session={session} />,
    reactors: <StopLever session={session} />,
    qc: <QcLever session={session} />,
    orders: <OrdersLever session={session} customer={customer} />,
    arrival: <VoyageLever session={session} countries={countries} />,
    production: (
      <>
        <ObjectiveLever session={session} />
        <div className="px-5 pb-4 text-[13px] leading-5 text-slate-600">
          {changesPlan || scenario.objective !== null ? <Replan session={session} /> : 'Change something else on the map first, then let the planner look for a schedule that deals with it.'}
        </div>
      </>
    ),
  };
  const elsewhere: Partial<Record<PartId, ReactNode>> = {
    stock: <>Stock is counted, not decided. It comes from the stock file on the <Link href="/planning-data" className="link">Planning data</Link> page.</>,
    selling: <>Selling prices follow butadiene. <button type="button" className="link" onClick={() => onSelect('price')}>Change the butadiene price</button> to move them.</>,
    margin: <>The margin is a result. <button type="button" className="link" onClick={() => onSelect('price')}>Change the butadiene price</button> or what the plant makes to move it.</>,
  };

  return (
    <section className="card grid grid-cols-1 overflow-hidden lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.9fr)]" aria-label={`${name}, details`}>
      <div className="space-y-4 px-5 py-4">
        <div>
          <h2 className="panel-title flex items-center gap-2"><Icon className="h-[18px] w-[18px] text-slate-500" aria-hidden="true" />{name}</h2>
          <p className="mt-1 text-sm leading-6 text-slate-700">{about}</p>
          <p className="mt-1 text-xs leading-5 text-slate-600">Based on: {basis}.</p>
          <Link href={page.href} className="link mt-1 inline-flex items-center gap-1 text-[13px]">{page.label}<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /></Link>
        </div>
        <Neighbours title="Depends on" items={LINKS.filter((link) => link.to === id).map((link) => ({ part: link.from, what: link.what }))} onSelect={onSelect} />
        <Neighbours title="Passes on to" items={LINKS.filter((link) => link.from === id).map((link) => ({ part: link.to, what: link.what }))} onSelect={onSelect} />
      </div>
      <div className="space-y-4 border-slate-200 px-5 py-4 max-lg:border-t lg:border-l">
        {id === 'production' && (
          <div>
            <h3 className="text-[13px] font-semibold text-slate-900">Schedule</h3>
            <StripAxis result={shown.result} />
            <CampaignStrip result={shown.result} grades={catalog?.groups ?? shown.result.grades} />
            <p className="mt-2 text-xs leading-5 text-slate-600">{stripNote([shown.result])}</p>
          </div>
        )}
        {facts && facts.rows.length > 0 && <div><h3 className="mb-1 text-[13px] font-semibold text-slate-900">{facts.title}</h3><Rows rows={facts.rows} /></div>}
        {id === 'reactors' && catalog && (
          <>
            <div>
              <h3 className="mb-1 text-[13px] font-semibold text-slate-900">Rules every plan keeps</h3>
              <ul className="list-disc space-y-1 pl-4 text-[13px] leading-5 text-slate-700">{rulesInWords(catalog.rules, nameOf).map((rule) => <li key={rule}>{rule}</li>)}</ul>
            </div>
            <details className="text-[13px]">
              <summary className="cursor-pointer font-medium text-ube-600 hover:text-ube-700">Which product may follow which</summary>
              <div className="mt-1"><Rows rows={followersOf(catalog.rules, catalog.groups.map((g) => g.id), nameOf)} /></div>
            </details>
          </>
        )}
      </div>
      <div className="border-slate-200 bg-slate-50/60 max-lg:border-t lg:border-l">
        {lever[id] ?? <p className="px-5 py-4 text-[13px] leading-5 text-slate-700">{elsewhere[id]}</p>}
      </div>
    </section>
  );
}
