/** Stock older than this no longer shows today's position (STALE_STOCK_DAYS in
 * Backend/optimization/planning.py: a plan that starts later gets a warning). */
export const STALE_STOCK_DAYS = 7;

/** Calendar days from an ISO day until today. */
export function daysSince(iso: string, today = new Date()): number {
  const [year, month, day] = iso.split('-').map(Number);
  return Math.round((Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) - Date.UTC(year, month - 1, day)) / 86_400_000);
}
