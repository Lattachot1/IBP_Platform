/** Calendar arithmetic on ISO days ('2026-12-09'). Everything runs in UTC, so no time zone can shift a day. */

const DAY_MS = 86_400_000;

const toUtc = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);

export function addDays(iso: string, days: number): string {
  return new Date(toUtc(iso) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Days from `from` to `to`; negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round((toUtc(to) - toUtc(from)) / DAY_MS);
}

/** The Monday on or before a day. */
export const mondayOf = (iso: string): string => addDays(iso, -((new Date(toUtc(iso)).getUTCDay() + 6) % 7));

/** '2026-12-09' -> '2026-12' */
export const monthOf = (iso: string) => iso.slice(0, 7);

/** Calendar months from one month to another: '2026-08' to '2026-12' is 4. */
export function monthsBetween(from: string, to: string): number {
  const count = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7));
  return count(to) - count(from);
}

/** '2026-08' and 7 -> '2027-03' */
export function addMonths(month: string, count: number): string {
  const total = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + count;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}

/** Today on the user's own calendar. */
export function todayIso(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
