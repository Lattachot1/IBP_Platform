import type { ForecastCell } from './api';

export interface MonthDemand {
  month: string;
  ordered: number;
  /** the part of the forecast above the orders, as in the plan */
  notOrdered: number;
  hasForecast: boolean;
}

/** Orders and the forecast still to be ordered, added up over the product groups. */
export function demandByMonth(cells: ForecastCell[]): MonthDemand[] {
  const months = new Map<string, MonthDemand>();
  for (const cell of cells) {
    const row = months.get(cell.month) ?? { month: cell.month, ordered: 0, notOrdered: 0, hasForecast: false };
    row.ordered += cell.ordered_tons;
    if (cell.tons !== null) {
      row.hasForecast = true;
      row.notOrdered += Math.max(0, cell.tons - cell.ordered_tons);
    }
    months.set(cell.month, row);
  }
  return Array.from(months.values()).sort((a, b) => a.month.localeCompare(b.month));
}
