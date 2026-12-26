// The orders of a plan on their way to the customer: when they leave the factory, sail and arrive. Pure functions.
//
// The client files name a loading date for every order and no arrival date. "Planned" is therefore the arrival the
// loading date leads to with the usual wait at the port and the usual voyage of that lane.

import type { OptimizeResult, PlannedOrder } from '@/features/optimize/types';
import { orderKey } from '@/features/plans/figures';
import type { Cargo, LateCargo } from '@/features/scenarios/supply';
import { addDays, daysBetween } from '@/lib/dates';

import type { Lane, ShippingLanes } from './api';
import { locate, type Place } from './places';

/** What holds an order up: it is not ready on its loading date, or its ship takes longer. */
export type Cause = 'factory' | 'voyage' | 'both';

export interface Delivery {
  key: string;
  order: PlannedOrder;
  lane: Lane | null;
  /** null when the ship-to code is not in the billing data */
  place: Place | null;
  byTruck: boolean;
  /** null: the plan does not make it */
  leaves: string | null;
  sails: string | null;
  arrives: string | null;
  /** nine out of ten arrive by then */
  arrivesBy: string | null;
  planned: string;
  /** days after `planned`; null when it does not arrive */
  lateDays: number | null;
  cause: Cause | null;
}

export type Voyage = { days: number; country: string | null } | null;

/** Days a voyage takes longer to a country. */
const extraDays = (voyage: Voyage, country: string | null | undefined) =>
  (voyage && (voyage.country === null || voyage.country === country) ? voyage.days : 0);

/** Every order due within the plan, the first arrival first. */
export function planDeliveries(result: OptimizeResult, lanes: ShippingLanes, countryName: (code: string) => string, voyage: Voyage = null): Delivery[] {
  const byShipTo = new Map(lanes.lanes.map((lane) => [lane.ship_to, lane]));
  const places = new Map<string, Place | null>();
  const placeOf = (lane: Lane) => {
    if (!places.has(lane.ship_to)) places.set(lane.ship_to, locate(lane.country, lane.place, countryName));
    return places.get(lane.ship_to)!;
  };
  return (result.planning?.orders ?? []).filter((order) => order.in_horizon).map((order): Delivery => {
    const lane = (order.ship_to && byShipTo.get(order.ship_to)) || null;
    const byTruck = lane?.country === lanes.home;
    const atSea = lane !== null && !byTruck;
    const port = atSea ? lanes.port?.days ?? 0 : 0;
    const slowPort = atSea ? lanes.port?.slow_days ?? port : 0;
    const transit = atSea ? lane.transit_days ?? 0 : 0;
    const slowTransit = atSea ? lane.transit_slow_days ?? transit : 0;
    const longer = atSea ? extraDays(voyage, lane.country) : 0;
    const leaves = order.ready_date && (order.ready_date > order.due_date ? order.ready_date : order.due_date);
    const waited = leaves ? daysBetween(order.due_date, leaves) : null;
    return {
      key: orderKey(order), order, lane, place: lane && placeOf(lane), byTruck,
      leaves,
      sails: leaves && addDays(leaves, port),
      arrives: leaves && addDays(leaves, port + transit + longer),
      arrivesBy: leaves && addDays(leaves, slowPort + slowTransit + longer),
      planned: addDays(order.due_date, port + transit),
      lateDays: waited === null ? null : waited + longer,
      cause: waited === null || waited > 0 ? (longer > 0 ? 'both' : 'factory') : longer > 0 ? 'voyage' : null,
    };
  }).sort((a, b) => (a.arrives ?? '9').localeCompare(b.arrives ?? '9') || a.key.localeCompare(b.key));
}

export const isLateDelivery = (delivery: Delivery) => delivery.lateDays === null || delivery.lateDays > 0;

const tonsOf = (deliveries: Delivery[]) => deliveries.reduce((sum, d) => sum + d.order.open_tons, 0);

/** Countries that are reached by sea, the most tons first. */
export function countriesBySea(deliveries: Delivery[], countryName: (code: string) => string): { code: string; name: string; tons: number }[] {
  const tons = new Map<string, number>();
  for (const { lane, byTruck, order } of deliveries) {
    if (lane?.country && !byTruck) tons.set(lane.country, (tons.get(lane.country) ?? 0) + order.open_tons);
  }
  return Array.from(tons, ([code, t]) => ({ code, name: countryName(code), tons: t })).sort((a, b) => b.tons - a.tons);
}

// ------------------------------------------------------------- ships

/** Orders that leave for the same place on the same day travel together. */
export interface Shipment {
  id: string;
  place: Place;
  deliveries: Delivery[];
  tons: number;
  sails: string;
  arrives: string;
  /** the latest of its orders */
  lateDays: number;
}

export function shipmentsOf(deliveries: Delivery[]): Shipment[] {
  const shipments = new Map<string, Shipment>();
  for (const delivery of deliveries) {
    const { place, sails, arrives, byTruck, lateDays } = delivery;
    if (byTruck || !place || !sails || !arrives) continue;
    // the usual days to the customer, so that a ship stays the same one while a delay is tried out
    const id = `${place.id}|${sails}|${daysBetween(delivery.order.due_date, delivery.planned)}`;
    const shipment = shipments.get(id) ?? { id, place, deliveries: [], tons: 0, sails, arrives, lateDays: 0 };
    shipment.deliveries.push(delivery);
    shipment.tons += delivery.order.open_tons;
    shipment.lateDays = Math.max(shipment.lateDays, lateDays ?? 0);
    shipments.set(id, shipment);
  }
  return Array.from(shipments.values()).sort((a, b) => a.sails.localeCompare(b.sails) || a.id.localeCompare(b.id));
}

/** Share of the voyage done on a day: below 0 it has not sailed, from 1 on it has arrived. */
export function progressOn({ sails, arrives }: { sails: string; arrives: string }, day: string): number {
  return daysBetween(sails, day) / Math.max(1, daysBetween(sails, arrives));
}

export const isAtSea = (voyage: { sails: string; arrives: string }, day: string) => voyage.sails <= day && day < voyage.arrives;

/** Tons at sea on each day from the first day of the plan until everything has arrived. */
export function tonsAtSea(shipments: Shipment[], firstDay: string, days: number): number[] {
  const tons = Array.from({ length: days }, () => 0);
  for (const { sails, arrives, tons: load } of shipments) {
    const from = Math.max(0, daysBetween(firstDay, sails));
    const to = Math.min(days, daysBetween(firstDay, arrives));
    for (let day = from; day < to; day += 1) tons[day] += load;
  }
  return tons;
}

// ------------------------------------------------------------- what a delay does

export interface DestinationImpact {
  /** Place.id; 'unknown' when no place is known */
  id: string;
  name: string;
  country: string | null;
  place: Place | null;
  byTruck: boolean;
  orders: number;
  tons: number;
  late: number;
  lateBefore: number;
  /** orders that arrive later than they would have */
  delayed: number;
  delayedTons: number;
  /** the longest delay against the plan before; null when an order does not come at all any more */
  worstDays: number | null;
  /** usual days from the factory gate to the customer */
  usualDays: number;
  freightUsd: number;
}

/** Days an order arrives later than before; null = it does not come any more, 0 = no later. */
export function delayOf(before: Delivery | undefined, after: Delivery): number | null {
  if (!after.arrives) return before && !before.arrives ? 0 : null;
  if (!before) return Math.max(0, after.lateDays ?? 0);
  if (!before.arrives) return 0;
  // an order that was moved to another loading date is compared with that date
  return Math.max(0, (after.lateDays ?? 0) - (before.lateDays ?? 0));
}

/** The destinations of a plan, those with the most delayed tons first. */
export function impactByDestination(before: Delivery[], after: Delivery[]): DestinationImpact[] {
  const earlier = new Map(before.map((d) => [d.key, d]));
  const rows = new Map<string, DestinationImpact>();
  for (const delivery of after) {
    const { place, lane, byTruck, order } = delivery;
    const id = place?.id ?? 'unknown';
    const row = rows.get(id) ?? {
      id, name: place?.name ?? 'Unknown place', country: lane?.country ?? null, place, byTruck, orders: 0, tons: 0, late: 0, lateBefore: 0,
      delayed: 0, delayedTons: 0, worstDays: 0, usualDays: 0, freightUsd: 0,
    };
    const was = earlier.get(delivery.key);
    const delay = delayOf(was, delivery);
    row.orders += 1;
    row.tons += order.open_tons;
    row.usualDays = Math.max(row.usualDays, daysBetween(order.due_date, delivery.planned));
    row.freightUsd += order.open_tons * (lane?.freight_usd_t ?? 0);
    if (isLateDelivery(delivery)) row.late += 1;
    if (was && isLateDelivery(was)) row.lateBefore += 1;
    if (delay === null || delay > 0) {
      row.delayed += 1;
      row.delayedTons += order.open_tons;
      row.worstDays = delay === null || row.worstDays === null ? null : Math.max(row.worstDays, delay);
    }
    rows.set(id, row);
  }
  return Array.from(rows.values()).sort((a, b) => b.delayedTons - a.delayedTons || b.tons - a.tons);
}

export interface DeliveryFigures {
  orders: number;
  tons: number;
  late: number;
  lateTons: number;
  /** the late ones that a longer voyage alone holds up */
  lateAtSea: number;
  freightUsd: number;
}

export function deliveryFigures(deliveries: Delivery[]): DeliveryFigures {
  const late = deliveries.filter(isLateDelivery);
  return {
    orders: deliveries.length, tons: tonsOf(deliveries), late: late.length, lateTons: tonsOf(late),
    lateAtSea: late.filter((d) => d.cause === 'voyage').length,
    freightUsd: deliveries.reduce((sum, d) => sum + d.order.open_tons * (d.lane?.freight_usd_t ?? 0), 0),
  };
}

/** What leaves the factory in the days from `day` on. */
export function leavingFrom(deliveries: Delivery[], day: string, days: number): { orders: number; tons: number } {
  const until = addDays(day, days);
  const leaving = deliveries.filter((d) => d.leaves !== null && d.leaves >= day && d.leaves < until);
  return { orders: leaving.length, tons: tonsOf(leaving) };
}

// ------------------------------------------------------------- butadiene coming in

export interface CargoShip {
  number: number;
  tons: number;
  sails: string;
  planned: string;
  arrives: string;
  lateDays: number;
}

/** The butadiene cargoes as ships; a late one has sailed on time and takes longer. */
export function cargoShips(cargoes: Cargo[], late: LateCargo | null, voyage: number): CargoShip[] {
  return cargoes.map(({ number, date, tons }) => {
    const lateDays = late?.number === number ? late.days : 0;
    return { number, tons, sails: addDays(date, -voyage), planned: date, arrives: addDays(date, lateDays), lateDays };
  });
}

/** What a scenario does to the arrivals, over all destinations. */
export interface ArrivalChange {
  delayed: number;
  delayedTons: number;
  /** on average over the delayed orders that still come */
  meanDays: number;
  /** no longer made at all */
  lost: number;
  sooner: number;
}

export function arrivalChange(before: Delivery[], after: Delivery[]): ArrivalChange {
  const earlier = new Map(before.map((d) => [d.key, d]));
  const change: ArrivalChange = { delayed: 0, delayedTons: 0, meanDays: 0, lost: 0, sooner: 0 };
  let days = 0;
  for (const delivery of after) {
    const was = earlier.get(delivery.key);
    const delay = delayOf(was, delivery);
    if (delay === null) change.lost += 1;
    else if (delay > 0) {
      change.delayed += 1;
      days += delay;
    } else if (was && (delivery.lateDays ?? 0) < (was.lateDays ?? Infinity)) change.sooner += 1;
    if (delay === null || delay > 0) change.delayedTons += delivery.order.open_tons;
  }
  change.meanDays = change.delayed ? days / change.delayed : 0;
  return change;
}
