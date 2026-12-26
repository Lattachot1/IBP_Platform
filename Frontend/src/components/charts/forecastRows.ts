export interface ForecastRow {
  /** 'YYYY-MM' */
  period: string;
  actual: number | null;
  /** also set on the last known month, so the dashed line starts there */
  forecast: number | null;
  band: [number, number] | null;
  /** another measure in the same unit */
  second?: number | null;
  secondForecast?: number | null;
}

/** Known months and forecast months as one line: the forecast starts on the last known month. */
export function joinRows(known: ForecastRow[], ahead: ForecastRow[]): ForecastRow[] {
  const last = known[known.length - 1];
  if (!last || last.actual === null) return [...known, ...ahead];
  const start: ForecastRow = { ...last, forecast: last.actual, band: [last.actual, last.actual], secondForecast: last.second ?? null };
  return [...known.slice(0, -1), start, ...ahead];
}
