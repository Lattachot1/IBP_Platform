/** The product groups' names and color slots, until the backend's own list is there. */

import type { GradeMeta } from './types';

export const GRADES: GradeMeta[] = [
  { id: 'BR150', disp: 'BR150', slot: 1 },
  { id: 'BR150B', disp: 'BR150B', slot: 2 },
  { id: 'BR360B', disp: 'BR360B', slot: 3 },
  { id: 'VCR412', disp: 'VCR-412', slot: 4 },
  { id: 'VCR617', disp: 'VCR-617', slot: 5 },
  { id: 'BR150L', disp: 'BR150L', slot: 6 },
  { id: 'BR150LGN', disp: 'BR150LGN', slot: 7 },
];

export function slotOf(gradeId: string): number {
  return GRADES.find((g) => g.id === gradeId)?.slot ?? 1;
}

export function dispOf(gradeId: string, grades: GradeMeta[] = GRADES): string {
  return grades.find((g) => g.id === gradeId)?.disp ?? gradeId;
}

/** 'UBEPOL BR150' -> 'BR150': the forecasts name a group like the client files do. */
export const groupOfProduct = (product: string) => product.split(' ').pop()!;

/** Fill of a product group, the same on every page (--s1..--s7 in globals.css). */
export const gradeColor = (gradeId: string) => `var(--s${slotOf(gradeId)})`;
/** Text on that fill. */
export const gradeInk = (gradeId: string) => `var(--s${slotOf(gradeId)}i)`;
