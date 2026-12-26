// The figures behind each part of the map, and the plant rules in words. Pure functions.

import type { OptimizeResult, PlantRules } from '@/features/optimize/types';
import { isLateDelivery } from '@/features/logistics/deliveries';
import { atMonth, groupsOfMaterials, isLate, marginOf } from '@/features/plans/figures';
import { cleaningsOf, runsOf } from '@/features/plans/schedule';
import { addDays, monthOf } from '@/lib/dates';
import { formatDay, formatMonth, formatPrice, formatRounded, formatShortDay, formatUsd, plural } from '@/lib/format';

import { averageButadiene, averagePrice, type PartId, type Picture, type Setting } from './map';

export interface Fact {
  /** a product group, or a text */
  label: string;
  group?: string;
  value: string;
}
export interface Facts {
  title: string;
  rows: Fact[];
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const tons = (n: number) => `${formatRounded(n)} t`;
const period = (from: string, days: number) => (days > 1 ? `${formatShortDay(from)} to ${formatShortDay(addDays(from, days - 1))}` : formatShortDay(from));

/** One row per product group of the plan, in its order; groups without a value are left out. */
const perGroup = (result: OptimizeResult, valueOf: (group: string) => string | null): Fact[] =>
  result.grades.flatMap(({ id, disp }) => {
    const value = valueOf(id);
    return value === null ? [] : [{ label: disp, group: id, value }];
  });

export function factsOf(part: PartId, { result, deliveries, money }: Picture, { economics, supply, scenario, today }: Setting, countryName: (code: string) => string): Facts | null {
  const { planning } = result;
  const products = planning?.products ?? [];
  const groupOf = groupsOfMaterials(result);
  const due = (planning?.orders ?? []).filter((o) => o.in_horizon);
  switch (part) {
    case 'demand': {
      return {
        title: 'Wanted in this plan',
        rows: perGroup(result, (group) => {
          const ordered = sum(due.filter((o) => groupOf[o.material_no] === group).map((o) => o.open_tons));
          const expected = sum((planning?.forecast ?? []).filter((f) => f.group === group).map((f) => f.to_produce));
          return ordered + expected >= 0.5 ? `${tons(ordered + expected)}, ${formatRounded((ordered / (ordered + expected)) * 100)}% ordered` : null;
        }),
      };
    }
    case 'supply': {
      if (!supply) return null;
      const late = result.disruptions?.butadiene ? scenario.cargo : null;
      return {
        title: 'Example deliveries',
        rows: [
          { label: `In the tanks on ${formatShortDay(result.start_date)}`, value: tons(supply.stockTons) },
          ...supply.cargoes.map((cargo) => ({
            label: `Cargo of ${formatShortDay(cargo.date)}`,
            value: `${tons(cargo.tons)}${late?.number === cargo.number && late.days ? `, comes ${formatShortDay(addDays(cargo.date, late.days))}` : ''}`,
          })),
        ],
      };
    }
    case 'price': {
      if (!economics) return null;
      const months = Array.from(new Set(result.days.map((day) => monthOf(day.iso))));
      return {
        title: 'Forecast, a ton',
        rows: [
          { label: `${formatMonth(economics.last_month)}, last known`, value: formatPrice(economics.last_butadiene) },
          ...months.map((month) => {
            const at = (which: 'low' | 'base' | 'high') => formatPrice(atMonth(economics.cases[which].butadiene, month) ?? 0);
            return { label: formatMonth(month), value: `${at('base')}, ${at('low')} to ${at('high')}` };
          }),
        ],
      };
    }
    case 'reactors':
      return {
        title: 'Cleanings in this plan',
        rows: (['p1', 'p2'] as const).map((pair, i) => ({
          label: i ? 'RX3-4' : 'RX1-2',
          value: cleaningsOf(result, pair).map((c) => period(addDays(result.start_date, c.start), c.days)).join('; ') || 'None',
        })),
      };
    case 'production': {
      const runs = runsOf(result).map((run) => ({ ...run, from: addDays(result.start_date, run.start) }));
      const ahead = runs.filter((run) => addDays(run.from, run.days) > today).slice(0, 5);
      return {
        title: ahead.length ? 'Now and next' : 'The last ones',
        rows: (ahead.length ? ahead : runs.slice(-3)).map((run) => ({
          label: result.grades.find((g) => g.id === run.grade)?.disp ?? run.grade, group: run.grade, value: `${period(run.from, run.days)}, ${tons(run.tons)}`,
        })),
      };
    }
    case 'selling':
      return economics && {
        title: 'Average in this plan, a ton',
        rows: perGroup(result, (group) => {
          const days = result.days.map((day) => ({ ...day, parts: day.parts.filter((p) => p.grade === group) }));
          const price = averagePrice({ ...result, days }, economics, money);
          return price ? `${formatPrice(price)}${economics.held_prices[group] ? ', last known' : ''}` : null;
        }),
      };
    case 'stock':
      return {
        title: planning?.snapshot_date ? `Released on ${formatDay(planning.snapshot_date)}` : 'Released at the start',
        rows: perGroup(result, (group) => {
          const own = products.filter((p) => p.group === group);
          return own.length ? tons(sum(own.map((p) => p.start_stock))) : null;
        }),
      };
    case 'qc': {
      const perDay = result.days.map((day, i) => ({ day: day.iso, tons: sum(products.map((p) => p.qc_release[i] ?? 0)) })).filter((d) => d.tons >= 0.5);
      return { title: 'Lots in QC when the plan starts', rows: perDay.length ? perDay.map((d) => ({ label: `Released on ${formatShortDay(d.day)}`, value: tons(d.tons) })) : [{ label: 'None', value: tons(0) }] };
    }
    case 'orders':
      return {
        title: 'Orders due in this plan',
        rows: perGroup(result, (group) => {
          const own = due.filter((o) => groupOf[o.material_no] === group);
          const late = own.filter(isLate);
          return own.length ? (late.length ? `${late.length} of ${own.length} late, ${tons(sum(late.map((o) => o.open_tons)))}` : `All ${own.length} on time`) : null;
        }),
      };
    case 'arrival': {
      if (!deliveries) return null;
      const countries = new Map<string, { orders: number; late: number }>();
      for (const delivery of deliveries) {
        const name = delivery.lane?.country ? countryName(delivery.lane.country) : 'Not known';
        const row = countries.get(name) ?? { orders: 0, late: 0 };
        row.orders += 1;
        row.late += isLateDelivery(delivery) ? 1 : 0;
        countries.set(name, row);
      }
      const rows = Array.from(countries, ([label, row]) => ({ label, ...row })).sort((a, b) => b.late - a.late || b.orders - a.orders);
      const shown = rows.slice(0, 7).map(({ label, orders, late }) => ({ label, value: late ? `${late} of ${orders} late` : `All ${orders} as planned` }));
      return { title: 'Where they go, most late orders first', rows: rows.length > 7 ? [...shown, { label: plural(rows.length - 7, 'more country', 'more countries'), value: `${sum(rows.slice(7).map((r) => r.late))} late` }] : shown };
    }
    case 'margin': {
      if (!economics) return null;
      const margin = marginOf(result, economics, money);
      const made = sum(result.days.flatMap((day) => day.parts.map((p) => p.tons)));
      const butadiene = made * economics.butadiene_per_ton * averageButadiene(result, economics, money);
      return {
        title: 'What the output leaves',
        rows: [
          { label: 'Output at selling prices', value: formatUsd(margin + butadiene) },
          { label: 'Butadiene in it', value: formatUsd(butadiene) },
          { label: 'Left over a ton', value: formatPrice(margin / Math.max(1, made)) },
        ],
      };
    }
  }
}

/** The plant rules every plan keeps. */
export function rulesInWords(rules: PlantRules, nameOf: (group: string) => string): string[] {
  const vcr = rules.vcr_grades.map(nameOf).join(' and ');
  const longest = Math.max(...Object.values(rules.min_run_days));
  const slow = Object.keys(rules.min_run_days).filter((group) => rules.min_run_days[group] === longest).map(nameOf).join(' and ');
  return [
    `${vcr} ${rules.vcr_grades.length > 1 ? 'need' : 'needs'} all four reactors, at least ${plural(rules.vcr_min_days, 'day')} in a row`,
    'Every other product runs on one pair at a time',
    `A pair is cleaned for ${plural(rules.cleaning_days, 'day')} before it has run ${rules.max_age_days}, never both at once`,
    `Once started, a product runs for some days: ${slow} the longest, at least ${longest}`,
    'No change of product on weekends and holidays, no overtime',
  ];
}

/** Which product may follow which, without going through another one. */
export function followersOf(rules: PlantRules, groups: string[], nameOf: (group: string) => string): Fact[] {
  return groups.map((group) => ({
    label: nameOf(group), group, value: rules.transitions.filter(([from]) => from === group).map(([, to]) => nameOf(to)).join(', ') || 'None',
  }));
}
