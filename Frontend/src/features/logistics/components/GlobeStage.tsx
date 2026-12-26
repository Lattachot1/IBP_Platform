import { useMemo, useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { X } from 'lucide-react';

import { DayPlayer, dayPosition } from '@/components/ui/DayPlayer';
import { groupsOfMaterials, orderKey } from '@/features/plans/figures';
import type { ScenarioSession } from '@/features/scenarios/ScenarioSession';
import { addDays, todayIso } from '@/lib/dates';
import { formatPrice, formatRounded, formatShortDay, plural } from '@/lib/format';

import { deliveryFigures, isAtSea, leavingFrom, progressOn, tonsAtSea, type CargoShip, type Shipment } from '../deliveries';
import { STAGE, TONES, type GlobeRoute, type GlobeShip, type Tone } from '../globe/types';
import { countryName } from '../useLanes';
import type { Logistics } from '../useLogistics';

const Globe = dynamic(() => import('../globe/Globe'), { ssr: false, loading: () => <p className="flex h-full items-center justify-center text-sm text-slate-300">Loading the globe</p> });

/** The route of the butadiene cargoes; the others carry the id of their destination. */
export const INBOUND = 'butadiene';
const LISTED = 7;

const LEGEND: { tone: Tone; label: string }[] = [
  { tone: 'onTime', label: 'On the way, as planned' }, { tone: 'late', label: 'On the way, late' },
  { tone: 'inbound', label: 'Butadiene coming in' }, { tone: 'idle', label: 'No ship that day' },
];

function Figure({ label, value, note, tone }: { label: string; value: ReactNode; note: ReactNode; tone?: Tone }) {
  return (
    <div className="px-5 py-3.5">
      <dt className="text-[13px] text-slate-300">{label}</dt>
      <dd className="mt-0.5 flex flex-wrap items-baseline gap-x-2">
        <span className="text-xl font-semibold tabular-nums text-white">{value}</span>
        <span className="flex items-baseline gap-1.5 text-xs text-slate-300">{tone && <i className="h-2 w-2 shrink-0 rounded-full" style={{ background: TONES[tone] }} aria-hidden="true" />}{note}</span>
      </dd>
    </div>
  );
}

const Late = ({ days }: { days: number }) => (
  <span className="whitespace-nowrap rounded bg-[#e8703a]/20 px-1.5 py-0.5 text-[11px] font-medium text-[#ffb48f]">{plural(days, 'day')} late</span>
);

/** How far a ship is on the day shown. */
function Voyage({ sails, arrives, day, tone }: { sails: string; arrives: string; day: string; tone: Tone }) {
  const progress = progressOn({ sails, arrives }, day);
  const text = progress < 0 ? `sails ${formatShortDay(sails)}, arrives ${formatShortDay(arrives)}` : progress >= 1 ? `arrived ${formatShortDay(arrives)}` : `sailed ${formatShortDay(sails)}, arrives ${formatShortDay(arrives)}`;
  return (
    <>
      <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-white/15"><span className="block h-full rounded-full" style={{ width: `${Math.min(1, Math.max(0, progress)) * 100}%`, background: TONES[tone] }} /></span>
      <span className="mt-1 block text-xs text-slate-300">{text}</span>
    </>
  );
}

const toneOf = (shipment: Shipment): Tone => (shipment.lateDays > 0 ? 'late' : 'onTime');
const cargoTone = (cargo: CargoShip): Tone => (cargo.lateDays > 0 ? 'late' : 'inbound');
export const placeTitle = (place: { name: string; country: string; roughly: boolean }) => (place.roughly ? place.name : `${place.name}, ${countryName(place.country)}`);

/** The globe with the ships of one day, what they carry, and the days to go through. */
export function GlobeStage({ session, logistics, selected, onSelect }: {
  session: ScenarioSession;
  logistics: Logistics;
  selected: string | null;
  onSelect: (route: string | null) => void;
}) {
  const { shipments, cargoes, days, home, origin, after, before, describe } = logistics;
  const today = todayIso();
  const [picked, setPicked] = useState<number | null>(null);
  const index = Math.min(days.length - 1, picked ?? Math.max(0, days.indexOf(today)));
  const day = days[index];

  const routes = useMemo(() => {
    const byPlace = new Map<string, GlobeRoute>();
    for (const shipment of shipments) {
      const { place, tons } = shipment;
      const route = byPlace.get(place.id) ?? { id: place.id, name: place.name, lat: place.lat, lon: place.lon, inbound: false, tone: 'idle' as Tone, tons: 0 };
      route.tons += tons;
      if (isAtSea(shipment, day) && route.tone !== 'late') route.tone = toneOf(shipment);
      byPlace.set(place.id, route);
    }
    const coming = cargoes.filter((cargo) => isAtSea(cargo, day));
    const list = Array.from(byPlace.values());
    if (cargoes.length) {
      list.push({
        id: INBOUND, name: origin.name, lat: origin.lat, lon: origin.lon, inbound: true, tons: 0,
        tone: !coming.length ? 'idle' : coming.some((c) => c.lateDays > 0) ? 'late' : 'inbound',
      });
    }
    return list;
  }, [shipments, cargoes, day, origin]);

  const atSea = useMemo(() => shipments.filter((s) => isAtSea(s, day)), [shipments, day]);
  const ships = useMemo((): GlobeShip[] => [
    ...atSea.map((s) => ({ id: s.id, route: s.place.id, tone: toneOf(s), progress: progressOn(s, day) })),
    ...cargoes.filter((c) => isAtSea(c, day)).map((c) => ({ id: `${INBOUND}-${c.number}`, route: INBOUND, tone: cargoTone(c), progress: progressOn(c, day) })),
  ], [atSea, cargoes, day]);
  const lit = useMemo(() => {
    const tons: Record<string, number> = {};
    for (const { place, order, byTruck } of before ?? []) if (place && !byTruck) tons[place.country] = (tons[place.country] ?? 0) + order.open_tons;
    const most = Math.max(1, ...Object.values(tons));
    return Object.fromEntries(Object.entries(tons).map(([country, t]) => [country, t / most]));
  }, [before]);
  const sea = useMemo(() => tonsAtSea(shipments, days[0], days.length), [shipments, days]);

  const figures = deliveryFigures(after ?? []);
  const was = deliveryFigures(before ?? []);
  const leaving = leavingFrom(after ?? [], day, 7);
  const cargo = cargoes.find((c) => isAtSea(c, day)) ?? cargoes.find((c) => c.arrives > day);
  const more = figures.late - was.late;

  return (
    <section aria-label="Ships" className="overflow-hidden rounded-xl text-white" style={{ background: STAGE }}>
      <dl className="grid grid-cols-2 divide-white/10 border-b border-white/10 lg:grid-cols-4 lg:divide-x">
        <Figure label={`At sea on ${formatShortDay(day)}`} value={`${formatRounded(atSea.reduce((sum, s) => sum + s.tons, 0))} t`} note={plural(atSea.length, 'shipment')} tone="onTime" />
        <Figure label="Leaves in the next 7 days" value={`${formatRounded(leaving.tons)} t`} note={plural(leaving.orders, 'order')} />
        <Figure label="Orders that arrive late" value={formatRounded(figures.late)} note={`of ${formatRounded(figures.orders)}${more ? `, ${formatRounded(Math.abs(more))} ${more > 0 ? 'more' : 'fewer'} than planned` : ''}`} tone="late" />
        <Figure label="Next butadiene cargo" value={cargo ? formatShortDay(cargo.arrives) : '-'} note={cargo ? `${formatRounded(cargo.tons)} t${cargo.lateDays ? `, ${plural(cargo.lateDays, 'day')} late` : ', example'}` : 'none in this plan'} tone={cargo?.lateDays ? 'late' : 'inbound'} />
      </dl>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_264px]">
        <div className="relative h-[380px] sm:h-[480px]">
          <Globe
            home={home} routes={routes} ships={ships} lit={lit} selected={selected} onSelect={onSelect}
            label={`Globe with ${plural(routes.length, 'route')} from ${home.name}. The list beside it and the tables below hold the same deliveries.`}
            describe={(id) => <RouteHint id={id} logistics={logistics} day={day} />}
          />
          <ul className="pointer-events-none absolute bottom-3 left-3 space-y-1 rounded-lg bg-[#0a2036]/80 px-2.5 py-2 text-[11px] text-slate-300">
            {LEGEND.filter(({ tone }) => tone !== 'inbound' || cargoes.length).map(({ tone, label }) => (
              <li key={tone} className="flex items-center gap-2"><i className="h-0.5 w-4 rounded" style={{ background: TONES[tone] }} aria-hidden="true" />{label}</li>
            ))}
          </ul>
        </div>
        <aside className="border-t border-white/10 px-5 py-4 max-lg:order-last lg:max-h-[480px] lg:overflow-y-auto lg:border-l lg:border-t-0" aria-label="Shipments">
          {selected === INBOUND ? <CargoList session={session} logistics={logistics} day={day} onClose={() => onSelect(null)} />
            : selected ? <DestinationPanel id={selected} logistics={logistics} day={day} session={session} describe={describe} onClose={() => onSelect(null)} />
              : <AtSeaList atSea={atSea} day={day} onSelect={onSelect} />}
        </aside>
        <div className="border-t border-white/10 px-5 pb-3 pt-4 lg:col-span-2">
          <DayPlayer days={days} value={index} onChange={setPicked} label="Day" today={today} dark>
            <SeaLine tons={sea} index={index} />
          </DayPlayer>
          <p className="mt-1 text-xs text-slate-400">The curve is the tons at sea. Ships that sailed before {formatShortDay(days[0])} are not in the client files. Lines are not the real sea routes.</p>
        </div>
      </div>
    </section>
  );
}

/** Tons at sea over the days, over the slider. */
function SeaLine({ tons, index }: { tons: number[]; index: number }) {
  const most = Math.max(1, ...tons);
  const width = Math.max(1, tons.length - 1);
  const line = tons.map((t, i) => `${i},${(1 - t / most) * 30 + 1}`).join(' ');
  return (
    <div className="relative mb-1.5 h-9" title={`${formatRounded(tons[index])} t at sea, at most ${formatRounded(most)} t`}>
      <svg viewBox={`0 0 ${width} 32`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden="true">
        <polygon points={`0,32 ${line} ${width},32`} fill={TONES.onTime} fillOpacity={0.22} />
        <polyline points={line} fill="none" stroke={TONES.onTime} strokeWidth={2} vectorEffect="non-scaling-stroke" />
      </svg>
      <span className="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white" style={{ left: dayPosition(index, tons.length), top: `${((1 - (tons[index] ?? 0) / most) * 30 + 1) / 0.32}%`, background: TONES.onTime }} aria-hidden="true" />
    </div>
  );
}

function RouteHint({ id, logistics, day }: { id: string; logistics: Logistics; day: string }) {
  if (id === INBOUND) return <><span className="block font-semibold text-slate-900">Butadiene from {logistics.origin.name}</span><span className="block">Example deliveries</span></>;
  const own = logistics.shipments.filter((s) => s.place.id === id);
  const now = own.filter((s) => isAtSea(s, day));
  const next = own.find((s) => s.sails > day);
  return (
    <>
      <span className="block font-semibold text-slate-900">{own[0] ? placeTitle(own[0].place) : id}</span>
      <span className="block">{formatRounded(own.reduce((sum, s) => sum + s.tons, 0))} t in this plan</span>
      {now.length > 0 && <span className="block">{formatRounded(now.reduce((sum, s) => sum + s.tons, 0))} t at sea, first arrival {formatShortDay(now.map((s) => s.arrives).sort()[0])}</span>}
      {!now.length && next && <span className="block">Next ship sails {formatShortDay(next.sails)}</span>}
    </>
  );
}

function PanelTitle({ children, onClose }: { children: ReactNode; onClose?: () => void }) {
  return (
    <div className="mb-3 flex items-start justify-between gap-2">
      <h2 className="text-sm font-semibold text-white">{children}</h2>
      {onClose && <button type="button" onClick={onClose} aria-label="Show every ship" title="Show every ship" className="-mr-1 rounded p-1 text-slate-300 hover:bg-white/10 hover:text-white"><X className="h-4 w-4" aria-hidden="true" /></button>}
    </div>
  );
}

/** Every ship on its way, the next arrival first. */
function AtSeaList({ atSea, day, onSelect }: { atSea: Shipment[]; day: string; onSelect: (route: string) => void }) {
  const [all, setAll] = useState(false);
  const list = [...atSea].sort((a, b) => a.arrives.localeCompare(b.arrives));
  return (
    <>
      <PanelTitle>Next arrivals</PanelTitle>
      {!list.length && <p className="text-[13px] leading-5 text-slate-300">No ship is at sea on {formatShortDay(day)}.</p>}
      <ul className="-mx-2 sm:max-xl:grid sm:max-xl:grid-cols-2 sm:max-xl:gap-x-6">
        {list.slice(0, all ? undefined : LISTED).map((shipment) => (
          <li key={shipment.id}>
            <button type="button" onClick={() => onSelect(shipment.place.id)} className="block w-full rounded-lg px-2 py-2 text-left text-[13px] hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">
              <span className="flex items-start justify-between gap-2">
                <span className="min-w-0 truncate font-medium text-white" title={placeTitle(shipment.place)}>{shipment.place.name}</span>
                <span className="whitespace-nowrap tabular-nums text-slate-200">{formatRounded(shipment.tons)} t</span>
              </span>
              <span className="mt-0.5 flex items-center justify-between gap-2 text-xs text-slate-300">arrives {formatShortDay(shipment.arrives)}{shipment.lateDays > 0 && <Late days={shipment.lateDays} />}</span>
            </button>
          </li>
        ))}
      </ul>
      {list.length > LISTED && <button type="button" className="mt-1 text-xs text-slate-300 underline underline-offset-2 hover:text-white" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${list.length}`}</button>}
    </>
  );
}

/** One destination: how long goods travel there, and its shipments. */
function DestinationPanel({ id, logistics, session, day, describe, onClose }: {
  id: string; logistics: Logistics; session: ScenarioSession; day: string; describe: Logistics['describe']; onClose: () => void;
}) {
  const { shipments, impact, lanes } = logistics;
  const row = impact.find((r) => r.id === id);
  const own = shipments.filter((s) => s.place.id === id);
  const first = own[0]?.deliveries[0];
  if (!row || !first) return <PanelTitle onClose={onClose}>No shipment goes there in this plan</PanelTitle>;
  const groups = groupsOfMaterials(session.base!.result);
  const slow = (first.lane?.transit_slow_days ?? 0) + (lanes?.port?.slow_days ?? 0);
  return (
    <>
      <PanelTitle onClose={onClose}>{row.place ? placeTitle(row.place) : row.name}</PanelTitle>
      <p className="text-[13px] leading-5 text-slate-300">
        {plural(row.orders, 'order')}, {formatRounded(row.tons)} t. Usually {plural(row.usualDays, 'day')} from the factory gate, nine out of ten within {slow}.
        {row.freightUsd > 0 && ` Freight about ${formatPrice(row.freightUsd / row.tons)} a ton.`}
      </p>
      <ul className="mt-3 divide-y divide-white/10">
        {own.map((shipment) => (
          <li key={shipment.id} className="py-2.5 text-[13px]">
            <span className="flex items-center justify-between gap-2"><span className="font-medium tabular-nums text-white">{formatRounded(shipment.tons)} t</span>{shipment.lateDays > 0 && <Late days={shipment.lateDays} />}</span>
            <Voyage sails={shipment.sails} arrives={shipment.arrives} day={day} tone={toneOf(shipment)} />
            <span className="mt-1 block text-xs leading-5 text-slate-300">
              {shipment.deliveries.map((d) => <span key={d.key} className="block truncate" title={describe(d.order)}>{orderKey(d.order)}, {session.words!.groupName(groups[d.order.material_no] ?? '')} {formatRounded(d.order.open_tons)} t</span>)}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

/** The butadiene cargoes: example values, and said so. */
function CargoList({ logistics, session, day, onClose }: { logistics: Logistics; session: ScenarioSession; day: string; onClose: () => void }) {
  const { cargoes, origin } = logistics;
  const { everyDays } = session.assumptions;
  return (
    <>
      <PanelTitle onClose={onClose}>Butadiene from {origin.name}</PanelTitle>
      <p className="text-[13px] leading-5 text-slate-300">Example: the client files name no supplier, ship or date. One cargo every {plural(everyDays, 'day')}, as much as the plan uses.</p>
      <ul className="mt-3 divide-y divide-white/10">
        {cargoes.map((cargo) => (
          <li key={cargo.number} className="py-2.5 text-[13px]">
            <span className="flex items-center justify-between gap-2"><span className="font-medium tabular-nums text-white">{formatRounded(cargo.tons)} t</span>{cargo.lateDays > 0 && <Late days={cargo.lateDays} />}</span>
            <Voyage sails={cargo.sails} arrives={cargo.arrives} day={day} tone={cargoTone(cargo)} />
          </li>
        ))}
      </ul>
      {cargoes.length > 0 && cargoes[cargoes.length - 1].arrives < addDays(day, 0) && <p className="mt-2 text-xs text-slate-300">Every cargo has arrived by then.</p>}
    </>
  );
}
