/** Number and date formatting shared by every page (en-US grouping). */

/** 12345.6 -> "12,345.6" */
export function formatNumber(n: number): string {
  return n.toLocaleString('en-US');
}

/** Rounded to a whole number; missing values show as "-". */
export function formatRounded(v: number | null | undefined): string {
  return v === null || v === undefined ? '-' : (Math.round(v) || 0).toLocaleString('en-US');      // || 0: no "-0"
}

/** Explicit sign for deltas: +1,500 / -300 / 0 (or fixed digits: +2.5). */
export function signed(n: number, digits = 0): string {
  const v = digits ? n.toFixed(digits) : formatNumber(Math.round(n));
  return n > 0 ? `+${v}` : `${v}`;
}

/** 12_345_678 -> "$12.3M", 845_000 -> "$845k" */
export function formatUsd(n: number): string {
  const size = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (size >= 999_500) return `${sign}$${(size / 1e6).toFixed(1)}M`;
  if (size >= 1000) return `${sign}$${Math.round(size / 1000)}k`;
  return `${sign}$${Math.round(size)}`;
}

/** A price: 1456.4 -> "$1,456" */
export const formatPrice = (n: number) => `${n < 0 ? '-' : ''}$${Math.abs(Math.round(n)).toLocaleString('en-US')}`;

/** +15%, -5%, 0% */
export const signedPct = (pct: number) => `${signed(pct)}%`;

/** formatUsd with an explicit plus. */
export const signedUsd = (n: number) => (n > 0 ? `+${formatUsd(n)}` : formatUsd(n));

/** "1 order", "3 orders"; `many` for nouns that need more than an s */
export const plural = (count: number, noun: string, many = `${noun}s`) => `${formatRounded(count)} ${count === 1 ? noun : many}`;

/** 0.162 -> "16.2%"; missing values show as "-". */
export const formatShare = (share: number | null | undefined, digits = 1) => (share === null || share === undefined ? '-' : `${(share * 100).toFixed(digits)}%`);

/** Round to an integer and keep it inside [lo, hi]; non-numbers become lo. */
export function clamp(n: number, lo: number, hi: number): number {
  const v = Number.isFinite(n) ? Math.round(n) : lo;
  return Math.min(hi, Math.max(lo, v));
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** '2026-12-09' -> '9 Dec 2026'. The text is split, not parsed as a Date, so no time zone can shift the day. */
export function formatDay(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

/** '2026-12-09' -> '9 Dec', where the year is clear from the page */
export function formatShortDay(iso: string): string {
  const [, month, day] = iso.slice(0, 10).split('-').map(Number);
  return `${day} ${MONTHS[month - 1]}`;
}

/** '2026-12' or '2026-12-01' -> 'Dec 2026' */
export function formatMonth(iso: string): string {
  const [year, month] = iso.split('-').map(Number);
  return `${MONTHS[month - 1]} ${year}`;
}
