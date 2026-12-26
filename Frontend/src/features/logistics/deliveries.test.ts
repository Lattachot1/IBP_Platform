import { describe, expect, it } from 'vitest';

import { order, planResult } from '@/features/plans/testPlans';

import type { ShippingLanes } from './api';
import {
  arrivalChange, cargoShips, deliveryFigures, impactByDestination, isAtSea, leavingFrom, planDeliveries, progressOn, shipmentsOf, tonsAtSea,
} from './deliveries';
import { distanceKm, locate, voyageDays } from './places';
import { PORTS, portNamed } from './ports';

const name = (code: string) => ({ DE: 'Germany', VN: 'Vietnam', TH: 'Thailand', SK: 'Slovakia' }[code] ?? code);

const lane = (ship_to: string, country: string, place: string | null, transit: number | null) => ({
  ship_to, country, place, incoterm: 'CIP', shipments: 5, tons: 500, last_month: '2026-08', transit_days: transit,
  transit_slow_days: transit && transit + 4, freight_usd_t: transit && 50,
});
const LANES: ShippingLanes = {
  home: 'TH', through: '2026-08', months: 24, port: { days: 6, slow_days: 10, shipments: 100 },
  lanes: [lane('7001', 'DE', 'Hamburg', 30), lane('7002', 'VN', 'Cat Lai/Sp-Itc', 3), lane('7003', 'TH', null, null)],
};

const ORDERS = [
  order({ order_no: 'SO-1', ship_to: '7001', due_date: '2026-12-12', ready_date: '2026-12-10' }),
  order({ order_no: 'SO-2', ship_to: '7002', due_date: '2026-12-12', ready_date: '2026-12-16', late_days: 4, status: 'late', open_tons: 40 }),
  order({ order_no: 'SO-3', ship_to: '7003', due_date: '2026-12-14', ready_date: '2026-12-14', open_tons: 20 }),
];
const byOrder = (result = planResult(ORDERS), voyage: Parameters<typeof planDeliveries>[3] = null) =>
  Object.fromEntries(planDeliveries(result, LANES, name, voyage).map((d) => [d.order.order_no, d]));

describe('deliveries of a plan', () => {
  it('leave on the loading date, wait at the port and take the usual voyage', () => {
    const { 'SO-1': onTime, 'SO-2': late, 'SO-3': truck } = byOrder();
    expect(onTime).toMatchObject({ leaves: '2026-12-12', sails: '2026-12-18', arrives: '2027-01-17', arrivesBy: '2027-01-25', planned: '2027-01-17', lateDays: 0, cause: null });
    expect(late).toMatchObject({ leaves: '2026-12-16', arrives: '2026-12-25', planned: '2026-12-21', lateDays: 4, cause: 'factory' });
    expect(truck).toMatchObject({ byTruck: true, leaves: '2026-12-14', arrives: '2026-12-14', lateDays: 0 });
  });

  it('arrive later when the ships to their country are slower', () => {
    const slower = byOrder(undefined, { days: 7, country: 'DE' });
    expect(slower['SO-1']).toMatchObject({ arrives: '2027-01-24', lateDays: 7, cause: 'voyage' });
    expect(slower['SO-2'].lateDays).toBe(4);
    const everywhere = byOrder(undefined, { days: 7, country: null });
    expect(everywhere['SO-2']).toMatchObject({ lateDays: 11, cause: 'both' });
    expect(everywhere['SO-3'].lateDays).toBe(0);              // a truck does not wait for a ship
  });

  it('do not arrive when the plan does not make them, and say so', () => {
    const result = planResult([order({ order_no: 'SO-9', ready_date: null, late_days: null, status: 'not_covered' })]);
    const [delivery] = planDeliveries(result, LANES, name);
    expect(delivery).toMatchObject({ leaves: null, arrives: null, lateDays: null, cause: 'factory' });
    expect(deliveryFigures([delivery])).toMatchObject({ orders: 1, late: 1, lateAtSea: 0 });
    expect(shipmentsOf([delivery])).toEqual([]);
  });

  it('keep orders to an unknown ship-to in the list', () => {
    const [delivery] = planDeliveries(planResult([order({ ship_to: '9999' })]), LANES, name);
    expect(delivery).toMatchObject({ lane: null, place: null, byTruck: false, lateDays: 0 });
  });
});

describe('ships', () => {
  const deliveries = planDeliveries(planResult([...ORDERS, order({ order_no: 'SO-4', ship_to: '7001', due_date: '2026-12-12', ready_date: '2026-12-11', open_tons: 60 })]), LANES, name);
  const shipments = shipmentsOf(deliveries);

  it('carry what leaves for the same place on the same day; trucks are no ships', () => {
    expect(shipments.map((s) => [s.place.name, s.tons, s.deliveries.length])).toEqual([['Hamburg', 160, 2], ['Ho Chi Minh City', 40, 1]]);
  });

  it('are at sea from the day they sail to the day before they arrive', () => {
    const [hamburg] = shipments;
    expect([isAtSea(hamburg, '2026-12-17'), isAtSea(hamburg, '2026-12-18'), isAtSea(hamburg, '2027-01-17')]).toEqual([false, true, false]);
    expect(progressOn(hamburg, '2027-01-02')).toBeCloseTo(0.5);
    const tons = tonsAtSea(shipments, '2026-12-18', 40);
    expect([tons[0], tons[4], tons[7], tons[29], tons[30]]).toEqual([160, 200, 160, 160, 0]);
  });

  it('are loaded in the days ahead', () => {
    expect(leavingFrom(deliveries, '2026-12-12', 3)).toEqual({ orders: 3, tons: 180 });
  });
});

describe('impact of a delay', () => {
  const before = planDeliveries(planResult(ORDERS), LANES, name);

  it('counts what arrives later than before, for each destination', () => {
    const after = planDeliveries(planResult(ORDERS), LANES, name, { days: 5, country: 'VN' });
    const [vietnam, ...others] = impactByDestination(before, after);
    expect(vietnam).toMatchObject({ name: 'Ho Chi Minh City', orders: 1, late: 1, lateBefore: 1, delayed: 1, delayedTons: 40, worstDays: 5, usualDays: 9 });
    expect(others.map((row) => row.delayed)).toEqual([0, 0]);
  });

  it('compares a moved order with its new loading date', () => {
    const moved = planDeliveries(planResult([{ ...ORDERS[0], due_date: '2026-12-20' }]), LANES, name);
    expect(impactByDestination(before, moved)[0].delayed).toBe(0);
  });

  it('has no days for an order that no longer comes', () => {
    const lost = planDeliveries(planResult([{ ...ORDERS[0], ready_date: null, late_days: null, status: 'not_covered' }]), LANES, name);
    expect(impactByDestination(before, lost)[0]).toMatchObject({ delayed: 1, worstDays: null });
  });
});

describe('places', () => {
  it('are found by the names on shipping papers', () => {
    expect(locate('VN', 'Cat Lai Hcm Vietnam', name)).toMatchObject({ name: 'Ho Chi Minh City', roughly: false });
    expect(locate('IN', 'Nhava Sheva Port', name)?.name).toBe('Nhava Sheva');
    expect(locate('SK', 'Hamburg', name)).toMatchObject({ name: 'Hamburg', country: 'SK' });     // a landlocked country, by its port
  });

  it('fall back to the middle of the country', () => {
    const inland = locate('SK', 'Somewhere inland', name)!;
    expect(inland).toMatchObject({ id: 'SK', name: 'Slovakia', roughly: true });
    expect([Math.round(inland.lat), Math.round(inland.lon)]).toEqual([49, 20]);
    expect(locate(null, 'Hamburg', name)).toBeNull();
  });

  it('do not mistake part of a word for a port', () => {
    expect(locate('DE', 'Colombova', name)?.roughly).toBe(true);
  });

  it('are a plausible voyage apart', () => {
    const [bangkok, ulsan] = [portNamed('Laem Chabang')!, portNamed('Ulsan')!];
    expect(Math.round(distanceKm(bangkok, ulsan) / 100)).toBe(38);
    expect(voyageDays(ulsan, bangkok)).toBe(9);
  });

  it('are listed once, at a possible position', () => {
    expect(new Set(PORTS.map((p) => p.name)).size).toBe(PORTS.length);
    expect(PORTS.filter((p) => Math.abs(p.lat) > 72 || Math.abs(p.lon) > 180)).toEqual([]);
  });
});

describe('all arrivals together', () => {
  const before = planDeliveries(planResult(ORDERS), LANES, name);

  it('counts later, lost and sooner orders apart', () => {
    const after = planDeliveries(planResult([
      { ...ORDERS[0], ready_date: '2026-12-18', late_days: 6, status: 'late' },
      { ...ORDERS[1], ready_date: '2026-12-12', late_days: 0, status: 'on_time' },
      { ...ORDERS[2], ready_date: null, late_days: null, status: 'not_covered' },
    ]), LANES, name);
    expect(arrivalChange(before, after)).toEqual({ delayed: 1, delayedTons: 120, meanDays: 6, lost: 1, sooner: 1 });
    expect(arrivalChange(before, before)).toEqual({ delayed: 0, delayedTons: 0, meanDays: 0, lost: 0, sooner: 0 });
  });
});

describe('butadiene cargoes', () => {
  it('sail on time and arrive late', () => {
    const cargoes = [{ number: 1, date: '2026-12-17', tons: 3000 }, { number: 2, date: '2026-12-31', tons: 3100 }];
    expect(cargoShips(cargoes, { number: 2, days: 4 }, 9)).toEqual([
      { number: 1, tons: 3000, sails: '2026-12-08', planned: '2026-12-17', arrives: '2026-12-17', lateDays: 0 },
      { number: 2, tons: 3100, sails: '2026-12-22', planned: '2026-12-31', arrives: '2027-01-04', lateDays: 4 },
    ]);
  });
});
