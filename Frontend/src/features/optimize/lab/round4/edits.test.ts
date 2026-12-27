import { expect, it } from 'vitest';

import type { HeldRun } from '@/features/plans/api';

import type { Draft } from '../../manualPlan';
import { addEdit, lengthEdit, moveEdit, ownOf, productEdit, removeEdit, type Ground } from './edits';

const draft: Draft = { campaigns: [['BR150', 3], ['BR150B', 4], ['BR360B', 5], ['BR150', 8]].map(([grade, days]) => ({ grade: String(grade), days: Number(days) })), cleanings: [], pair_plan: [] };
const longer: HeldRun = { grade: 'BR360B', first: 7, last: 11, least: true };
const moved: HeldRun = { grade: 'BR150B', first: 3, last: 6, start: true, least: true };
const ground: Ground = { draft, held: [longer, moved], rules: null, firstDay: 1 };

it('knows what was set about a run', () => {
  expect(ownOf(ground, 2)).toEqual([longer]);
  expect(ownOf(ground, 1)).toEqual([moved]);
  expect(ownOf(ground, 3)).toEqual([]);
});

it('a move leaves its old days, and what was set about other runs goes along', () => {
  const edit = moveEdit(ground, 1, 5);
  expect(edit.choice).toMatchObject({ keep: { grade: 'BR150B', first: 5, last: 8, was: 3 }, held: [longer] });
  expect(edit.set).toEqual({ grade: 'BR150B', first: 5, last: 8, start: true, least: true, most: false });
  expect(edit.direct!.campaigns.reduce((sum, c) => sum + c.days, 0)).toBe(20);
});

it('a longer run stays at least that long, a shorter one at most; its first day stays where it was set', () => {
  expect(lengthEdit(ground, 2, 6)).toMatchObject({ choice: { held: [moved] }, set: { grade: 'BR360B', first: 7, last: 12, least: true, most: false, start: false } });
  expect(lengthEdit(ground, 1, 3)).toMatchObject({ choice: { held: [longer, { grade: 'BR150B', first: 3, last: 3, start: true }] }, set: { least: false, most: true, start: true } });
});

it('another product takes only the days that are still to come', () => {
  expect(productEdit({ ...ground, firstDay: 5 }, 1, 'BR150')).toMatchObject({ choice: { held: [longer] }, set: { grade: 'BR150', first: 5, last: 6, there: true } });
});

it('one more run leaves it open which run makes room, and leaves alone what was set', () => {
  const { choice } = addEdit(ground, 12, 4, 'BR150B');
  expect(choice.campaigns).toBeUndefined();
  expect(choice).toMatchObject({ keep: { grade: 'BR150B', first: 12, last: 15 }, held: [longer, moved] });
});

it('takes a run out and forgets what was set about it', () => {
  const edit = removeEdit(ground, 2);
  expect(edit.direct!.campaigns.map((c) => c.grade)).not.toContain('BR360B');
  expect(edit).toMatchObject({ set: null, own: [longer] });
});
