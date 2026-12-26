// Butadiene deliveries for what-if questions. The client files hold neither tank stock nor deliveries, so both are
// worked out from the plan: cargoes that bring exactly what it uses, with a few days in reserve. Pages that show them
// must say so. Pure functions.

import type { ButadieneSupply, OptimizeResult } from '@/features/optimize/types';
import { addDays } from '@/lib/dates';

export interface SupplyAssumptions {
  /** days between two cargoes */
  everyDays: number;
  /** days of use still in the tanks when a cargo arrives */
  reserveDays: number;
  /** port the cargoes come from (features/logistics/ports.ts) */
  origin: string;
}

export const SUPPLY_DEFAULTS: SupplyAssumptions = { everyDays: 14, reserveDays: 5, origin: 'Ulsan' };

export interface Cargo {
  /** 1, 2, 3 in the order they arrive */
  number: number;
  date: string;
  tons: number;
}

export interface Supply {
  /** butadiene in the tanks when the plan starts */
  stockTons: number;
  cargoes: Cargo[];
}

/** Butadiene a plan uses on each of its days. */
export function dailyUse(result: OptimizeResult, perTon: number): number[] {
  return result.days.map((day) => day.parts.reduce((sum, part) => sum + part.tons, 0) * perTon);
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

/** A supply the plan never runs short of: every cargo lasts until `reserveDays` after the next one, also after the plan. */
export function supplyFor(result: OptimizeResult, perTon: number, { everyDays, reserveDays }: Omit<SupplyAssumptions, 'origin'>): Supply {
  const planned = dailyUse(result, perTon);
  const usual = sum(planned) / (planned.filter((tons) => tons > 0).length || 1);
  const usedBetween = (from: number, to: number) => {
    let tons = 0;
    for (let day = from; day < to; day += 1) tons += planned[day] ?? usual;
    return Math.ceil(tons);
  };
  const first = Math.floor(everyDays / 2);
  const cargoes: Cargo[] = [];
  for (let day = first; day < planned.length; day += everyDays) {
    const tons = usedBetween(day + reserveDays, day + reserveDays + everyDays);
    if (tons > 0) cargoes.push({ number: cargoes.length + 1, date: addDays(result.start_date, day), tons });
  }
  return { stockTons: usedBetween(0, first + reserveDays), cargoes };
}

export interface LateCargo {
  number: number;
  days: number;
}

/** The deliveries as the planner takes them, one of them late. */
export function deliveriesOf(supply: Supply, late: LateCargo | null): ButadieneSupply {
  return {
    stock_tons: supply.stockTons,
    deliveries: supply.cargoes.map((cargo) => ({
      date: addDays(cargo.date, late?.number === cargo.number ? late.days : 0), tons: cargo.tons,
    })),
  };
}

/** Butadiene left at the end of each day when the plan runs as it stands. */
export function tankLevels(result: OptimizeResult, perTon: number, supply: ButadieneSupply): number[] {
  const arrived = new Map<string, number>();
  for (const { date, tons } of supply.deliveries) arrived.set(date, (arrived.get(date) ?? 0) + tons);
  let level = supply.stock_tons;
  return dailyUse(result, perTon).map((used, i) => {
    level = Math.max(0, level + (arrived.get(result.days[i].iso) ?? 0) - used);
    return level;
  });
}
