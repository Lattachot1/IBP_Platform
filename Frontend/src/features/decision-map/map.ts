// The parts of a plan, how they depend on each other, and what a scenario does to each of them. Pure functions.

import type { OptimizeResult } from '@/features/optimize/types';
import { deliveryFigures, type Delivery } from '@/features/logistics/deliveries';
import { atMonth, figureInfo, figuresOf, marginOf, priceOf, type EconomicsCaseId, type Verdict } from '@/features/plans/figures';
import { cleaningsOf, runsOf } from '@/features/plans/schedule';
import type { Economics } from '@/features/prices/api';
import type { Scenario } from '@/features/scenarios/scenario';
import type { Supply } from '@/features/scenarios/supply';
import { addDays, monthOf } from '@/lib/dates';
import { formatDay, formatPrice, formatRounded, formatShortDay, formatUsd, plural, signed, signedUsd } from '@/lib/format';

export type PartId = 'demand' | 'supply' | 'price' | 'reactors' | 'production' | 'selling' | 'stock' | 'qc' | 'orders' | 'arrival' | 'margin';

export interface Link {
  from: PartId;
  to: PartId;
  /** what is handed on */
  what: string;
}

/** What depends on what. */
export const LINKS: Link[] = [
  { from: 'demand', to: 'production', what: 'Tons of each product, and by when' },
  { from: 'supply', to: 'production', what: 'Butadiene for every ton of rubber' },
  { from: 'reactors', to: 'production', what: 'Days that can run, and which grade may follow which' },
  { from: 'stock', to: 'production', what: 'What is there need not be made' },
  { from: 'production', to: 'qc', what: 'Rubber to be checked' },
  { from: 'qc', to: 'orders', what: 'Rubber that may load' },
  { from: 'stock', to: 'orders', what: 'Rubber that can load at once' },
  { from: 'orders', to: 'arrival', what: 'The day an order leaves the factory' },
  { from: 'production', to: 'margin', what: 'Tons to sell' },
  { from: 'price', to: 'selling', what: 'Prices that follow a month or two later' },
  { from: 'price', to: 'margin', what: 'The cost of butadiene' },
  { from: 'selling', to: 'margin', what: 'What a ton sells for' },
];

/** One version of the plan with all the map shows of it. */
export interface Picture {
  result: OptimizeResult;
  /** null when the destinations are not known */
  deliveries: Delivery[] | null;
  money: EconomicsCaseId;
}

/** What stays the same in every version. */
export interface Setting {
  /** the current plan: prices are averaged over what it makes, so that they move with the price alone */
  plan: OptimizeResult;
  economics: Economics | null;
  supply: Supply | null;
  scenario: Scenario;
  today: string;
}

type Better = 'higher' | 'lower' | 'neither';
/** A quantity the versions are compared by. */
interface Measure {
  amount: number | null;
  better: Better;
  text: (difference: number) => string;
  /** a smaller difference is none */
  smallest: number;
}
interface Reading {
  value: string;
  unit?: string;
  detail: string;
  /** the first one that differs is what changed */
  measures: Measure[];
}

export type Tone = Exclude<Verdict, 'same'> | 'changed';
export interface Part {
  id: PartId;
  value: string;
  unit?: string;
  detail: string;
  /** against the current plan; null when the scenario leaves this part alone */
  change: { text: string; tone: Tone } | null;
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const tons = (n: number) => `${formatRounded(n)} t`;
const signedTons = (n: number) => `${signed(n)} t`;
const signedDays = (n: number) => `${signed(n)} ${Math.abs(n) === 1 ? 'day' : 'days'}`;
const UNKNOWN: Reading = { value: '-', detail: '', measures: [] };

/** Rubber through quality control within the plan: the lots that waited there, and the output that leaves it in time. */
export function releasedTons(result: OptimizeResult): number {
  const planning = result.planning;
  const inTime = result.days.length - (planning?.qc_days ?? 0);
  return sum((planning?.products ?? []).map((p) => sum(p.qc_release) + sum(p.produced.slice(0, Math.max(0, inTime)))));
}

/** Ordered tons that load in the plan, and expected ones that are not ordered yet. */
export function wantedTons(result: OptimizeResult): { ordered: number; expected: number } {
  return {
    ordered: sum((result.planning?.orders ?? []).filter((o) => o.in_horizon).map((o) => o.open_tons)),
    expected: sum((result.planning?.forecast ?? []).map((f) => f.to_produce)),
  };
}

/** USD a ton of the plan's output sells for on average. */
export function averagePrice(plan: OptimizeResult, economics: Economics, which: EconomicsCaseId): number {
  let made = 0;
  let usd = 0;
  for (const day of plan.days) {
    for (const part of day.parts) {
      const price = priceOf(economics, part.grade, monthOf(day.iso), which);
      if (price === null) continue;
      made += part.tons;
      usd += part.tons * price;
    }
  }
  return usd / Math.max(1, made);
}

/** USD a ton of butadiene costs on average over the output of the plan. */
export function averageButadiene(plan: OptimizeResult, economics: Economics, which: EconomicsCaseId): number {
  let made = 0;
  let usd = 0;
  for (const day of plan.days) {
    const output = sum(day.parts.map((part) => part.tons));
    made += output;
    usd += output * (atMonth(economics.cases[which]?.butadiene, monthOf(day.iso)) ?? 0);
  }
  return usd / Math.max(1, made);
}

/** Days on which a reactor pair stands still because of a stop. */
const stoppedDays = (result: OptimizeResult) => result.days.filter((day) => day.p1 === 'stop' || day.p2 === 'stop').length;

const READ: Record<PartId, (picture: Picture, setting: Setting) => Reading> = {
  demand({ result }) {
    const { ordered, expected } = wantedTons(result);
    return {
      value: formatRounded(ordered + expected), unit: 't', detail: `${tons(ordered)} ordered, ${tons(expected)} expected`,
      measures: [{ amount: ordered + expected, better: 'neither', text: signedTons, smallest: 0.5 }],
    };
  },
  supply({ result }, { supply, scenario, today }) {
    const { cargo } = scenario;
    const late = supply?.cargoes.find((c) => c.number === cargo?.number);
    const next = supply?.cargoes.find((c) => c.date >= today) ?? supply?.cargoes[0];
    const short = result.disruptions?.butadiene?.first_short_day;
    // a kept plan runs until the tanks are empty; a new one makes less before, where it hurts least
    const what = result.mode === 'manual' ? 'tanks empty' : 'less output';
    const days = late && result.disruptions?.butadiene ? cargo!.days : 0;           // the current plan does not know of the delay
    return {
      value: plural(supply?.cargoes.length ?? 0, 'cargo', 'cargoes'),
      detail: days ? `${formatShortDay(late!.date)} comes on ${formatShortDay(addDays(late!.date, days))}${short ? `, ${what} from ${formatShortDay(short)}` : ''}`
        : next ? `The next on ${formatShortDay(next.date)}, an example` : 'None needed in this plan',
      measures: [{ amount: days, better: 'lower', text: (n) => `${plural(n, 'day')} late`, smallest: 1 }],
    };
  },
  price({ money }, { plan, economics }) {
    if (!economics) return UNKNOWN;
    const at = averageButadiene(plan, economics, money);
    return {
      value: formatPrice(at), unit: 'a ton', detail: `${formatPrice(averageButadiene(plan, economics, 'low'))} to ${formatPrice(averageButadiene(plan, economics, 'high'))} expected`,
      measures: [{ amount: at, better: 'lower', text: (n) => `${n > 0 ? '+' : ''}${formatPrice(n)}`, smallest: 1 }],
    };
  },
  reactors({ result }, { today }) {
    const cleanings = (['p1', 'p2'] as const).flatMap((pair, i) => cleaningsOf(result, pair).map((c) => ({ pair: i ? 'RX3-4' : 'RX1-2', from: addDays(result.start_date, c.start) })));
    const next = cleanings.filter((c) => c.from >= today).sort((a, b) => a.from.localeCompare(b.from))[0];
    const stopped = stoppedDays(result);
    return {
      value: plural(cleanings.length, 'cleaning'), detail: next ? `${next.pair} from ${formatShortDay(next.from)}` : 'None ahead',
      measures: [{ amount: stopped, better: 'lower', text: (n) => `${plural(n, 'day')} stopped`, smallest: 1 }],
    };
  },
  production({ result }) {
    const figures = figuresOf(result, null);
    return {
      value: formatRounded(figures.production), unit: 't', detail: `${plural(runsOf(result).length, 'campaign')}, ${tons(figures.forecastShort)} of the forecast open`,
      measures: [
        { amount: figures.production, better: 'higher', text: signedTons, smallest: 5 },
        { amount: figures.forecastShort, better: 'lower', text: (n) => (n > 0 ? `${tons(n)} more left open` : `${tons(-n)} less left open`), smallest: 5 },
      ],
    };
  },
  selling({ money }, { plan, economics }) {
    if (!economics) return UNKNOWN;
    const at = averagePrice(plan, economics, money);
    return {
      value: formatPrice(at), unit: 'a ton', detail: 'Average of what the plan makes',
      measures: [{ amount: at, better: 'higher', text: (n) => `${n > 0 ? '+' : ''}${formatPrice(n)}`, smallest: 1 }],
    };
  },
  stock({ result }) {
    const planning = result.planning;
    const waiting = sum((planning?.products ?? []).map((p) => sum(p.qc_release)));
    const start = sum((planning?.products ?? []).map((p) => p.start_stock));
    return {
      value: formatRounded(start), unit: 't', detail: `${planning?.snapshot_date ? `On ${formatDay(planning.snapshot_date)}` : 'At the start'}, ${tons(waiting)} more in QC`,
      measures: [{ amount: start, better: 'higher', text: signedTons, smallest: 0.5 }],
    };
  },
  qc({ result }) {
    const days = result.planning?.qc_days ?? 0;
    const released = releasedTons(result);
    return {
      value: plural(days, 'day'), detail: `${tons(released)} released in the plan`,
      measures: [
        { amount: days, better: 'lower', text: signedDays, smallest: 1 },
        { amount: released, better: 'higher', text: signedTons, smallest: 5 },
      ],
    };
  },
  orders({ result }, { economics }) {
    const figures = figuresOf(result, economics);
    const late = figures.late + figures.notCovered;
    return {
      value: formatRounded(figures.onTime), unit: `of ${formatRounded(figures.orders)} on time`,
      detail: late ? `${formatRounded(late)} late${figures.lateValue === null ? `, ${tons(figures.lateTons)}` : `, worth ${formatUsd(figures.lateValue)}`}` : 'None late',
      measures: [
        { amount: figures.onTime, better: 'higher', text: (n) => `${signed(n)} on time`, smallest: 1 },
        { amount: figures.lateTonDays, better: 'lower', text: (n) => (n > 0 ? 'late ones wait longer' : 'late ones wait less'), smallest: 1 },
      ],
    };
  },
  arrival({ deliveries }) {
    if (!deliveries) return { ...UNKNOWN, detail: 'Destinations not known' };
    const figures = deliveryFigures(deliveries);
    const sea = deliveries.filter((d) => d.lane && !d.byTruck).length;
    const worst = sum(deliveries.map((d) => (d.lateDays === null ? 0 : d.lateDays)));
    return {
      value: formatRounded(figures.orders - figures.late), unit: `of ${formatRounded(figures.orders)} as planned`, detail: `${formatRounded(sea)} by sea, ${formatRounded(figures.orders - sea)} by truck`,
      measures: [
        { amount: figures.orders - figures.late, better: 'higher', text: (n) => `${signed(n)} as planned`, smallest: 1 },
        { amount: worst, better: 'lower', text: (n) => (n > 0 ? 'late ones come later' : 'late ones come sooner'), smallest: 1 },
      ],
    };
  },
  margin({ result, money }, { economics }) {
    if (!economics) return UNKNOWN;
    const at = marginOf(result, economics, money);
    const [low, high] = [marginOf(result, economics, 'low'), marginOf(result, economics, 'high')].sort((a, b) => a - b);
    return {
      value: formatUsd(at), detail: `${formatUsd(low)} to ${formatUsd(high)} with the price`,
      measures: [{ amount: at, better: 'higher', text: signedUsd, smallest: figureInfo('margin').smallest }],
    };
  },
};

function changeOf(before: Measure[], after: Measure[]): Part['change'] {
  for (let i = 0; i < Math.min(before.length, after.length); i += 1) {
    const [was, is] = [before[i].amount, after[i].amount];
    if (was === null || is === null) continue;
    const difference = is - was;
    if (Math.abs(difference) < after[i].smallest) continue;
    const { better, text } = after[i];
    return { text: text(difference), tone: better === 'neither' ? 'changed' : difference > 0 === (better === 'higher') ? 'better' : 'worse' };
  }
  return null;
}

/** Every part as it is in one version of the plan, and what that version changes. */
export function partsOf(current: Picture, shown: Picture, setting: Setting): Record<PartId, Part> {
  return Object.fromEntries((Object.keys(READ) as PartId[]).map((id) => {
    const after = READ[id](shown, setting);
    const { value, unit, detail } = after;
    return [id, { id, value, unit, detail, change: shown === current ? null : changeOf(READ[id](current, setting).measures, after.measures) }];
  })) as Record<PartId, Part>;
}

/** Where a scenario is set: the lever of each part. */
export function changedParts(scenario: Scenario): Set<PartId> {
  const parts = new Set<PartId>();
  if (scenario.demandPct || Object.values(scenario.groupPct).some((pct) => pct !== 0)) parts.add('demand');
  if (scenario.orderChanges.length || scenario.newOrders.length) parts.add('orders');
  if (scenario.stop?.days) parts.add('reactors');
  if (scenario.cargo?.days) parts.add('supply');
  if (scenario.qcDays !== null) parts.add('qc');
  if (scenario.voyage?.days) parts.add('arrival');
  if (scenario.price !== 'base' && (scenario.price !== 'changed' || scenario.pricePct !== 0)) parts.add('price');
  return parts;
}

/** The change travels along a link when both of its ends are different. */
export const carries = (link: Link, parts: Record<PartId, Part>) => parts[link.from].change !== null && parts[link.to].change !== null;
