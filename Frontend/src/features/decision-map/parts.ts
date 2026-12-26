// What each part of the map is called, what it means and where its figures come from.

import { CircleDollarSign, ClipboardList, Coins, Factory, FlaskConical, Fuel, PackageCheck, Ship, Tags, TrendingUp, Warehouse, type LucideIcon } from 'lucide-react';

import type { PartId } from './map';

export interface PartInfo {
  name: string;
  icon: LucideIcon;
  about: string;
  /** where its figures come from */
  basis: string;
  /** the page with the details */
  page: { href: string; label: string };
}

export const PARTS: Record<PartId, PartInfo> = {
  demand: {
    name: 'Demand', icon: TrendingUp,
    about: 'Orders the plan has to serve, and demand that is forecast but not ordered yet. Orders come first.',
    basis: 'Order file and demand forecast', page: { href: '/forecast', label: 'Demand forecast' },
  },
  supply: {
    name: 'Butadiene deliveries', icon: Fuel,
    about: 'Without butadiene the plant stands still. The tanks last for a few days when a cargo is late.',
    basis: 'Example values, the client files hold no tank stock and no cargoes', page: { href: '/logistics', label: 'Logistics globe' },
  },
  price: {
    name: 'Butadiene price', icon: CircleDollarSign,
    about: 'The largest cost in a ton of rubber. Selling prices follow it, but a month or two later.',
    basis: 'Price forecast from the monthly history', page: { href: '/prices', label: 'Prices' },
  },
  reactors: {
    name: 'Reactors', icon: FlaskConical,
    about: 'Two pairs, RX1-2 and RX3-4. They decide what can run, for how long and in which order.',
    basis: 'Plant rules of the client', page: { href: '/optimize', label: 'Production plan' },
  },
  production: {
    name: 'Production plan', icon: Factory,
    about: 'Which product runs on which day. The planner serves orders first, then minimum stock, then the forecast, with as few changes as it can.',
    basis: 'The planner, from everything that leads here', page: { href: '/optimize', label: 'Production plan' },
  },
  selling: {
    name: 'Selling prices', icon: Tags,
    about: 'What a ton of each product sells for, one price model per product.',
    basis: 'Price forecast from invoices and the butadiene price', page: { href: '/prices', label: 'Prices' },
  },
  stock: {
    name: 'Stock', icon: Warehouse,
    about: 'Rubber that is released and can load at once. What is in stock need not be made.',
    basis: 'Stock file', page: { href: '/orders', label: 'Orders and stock' },
  },
  qc: {
    name: 'Quality control', icon: ClipboardList,
    about: 'Every lot waits for its release. Rubber made today can load only after that.',
    basis: 'Stock file and the usual release time', page: { href: '/orders', label: 'Orders and stock' },
  },
  orders: {
    name: 'Orders at the gate', icon: PackageCheck,
    about: 'An order is on time when all of its rubber is released on the day it has to load.',
    basis: 'Order file and this plan', page: { href: '/orders', label: 'Orders and stock' },
  },
  arrival: {
    name: 'Arrival', icon: Ship,
    about: 'The loading day plus the usual wait at the port and the usual voyage. The client files name no arrival dates.',
    basis: 'This plan and the voyages of past invoices', page: { href: '/logistics', label: 'Logistics globe' },
  },
  margin: {
    name: 'Margin over butadiene', icon: Coins,
    about: 'The output at forecast selling prices minus the butadiene in it. Other costs are not in the client files.',
    basis: 'This plan and both price forecasts', page: { href: '/prices', label: 'Prices' },
  },
};
