import { describe, expect, it } from 'vitest';

import { planResult } from '@/features/plans/testPlans';

import { begin, editReducer, isEdited, type EditState, type Step } from './editHistory';
import type { Draft } from './manualPlan';

const draft = (first: number): Draft => ({
  campaigns: [{ grade: 'BR150', days: first }, { grade: 'VCR412', days: 10 - first }], cleanings: [], pair_plan: [],
});
const step = (first: number): Step => ({ draft: draft(first), result: planResult([], { solve_s: first }, draft(first).campaigns) });
const checked = (state: EditState, first: number, more: { keep?: boolean; latest?: boolean } = {}) =>
  editReducer(state, { type: 'checked', step: step(first), keep: more.keep ?? true, latest: more.latest ?? true })!;

describe('editing a plan', () => {
  it('shows a drag at once and keeps a version when it ends', () => {
    let state = begin(step(4));
    state = editReducer(state, { type: 'show', draft: draft(5) })!;
    expect(state.draft.campaigns[0].days).toBe(5);
    expect(isEdited(state)).toBe(false);
    state = checked(state, 5, { keep: false });              // figures during the drag
    expect(state.result.solve_s).toBe(5);
    expect(state.steps).toHaveLength(1);
    state = checked(state, 5);
    expect(state.steps).toHaveLength(2);
    expect(isEdited(state)).toBe(true);
  });

  it('keeps what the planner did meanwhile when an older check answers', () => {
    let state = begin(step(4));
    state = editReducer(state, { type: 'show', draft: draft(7) })!;
    state = checked(state, 5, { latest: false });
    expect(state.draft.campaigns[0].days).toBe(7);
    expect(state.result.solve_s).toBe(5);
    expect(state.checking).toBe(true);
  });

  it('goes back and forward, and drops the redo steps after a new edit', () => {
    let state = checked(checked(begin(step(4)), 5), 6);
    state = editReducer(state, { type: 'undo' })!;
    expect([state.draft.campaigns[0].days, state.result.solve_s]).toEqual([5, 5]);
    state = editReducer(state, { type: 'redo' })!;
    expect(state.draft.campaigns[0].days).toBe(6);
    expect(editReducer(state, { type: 'redo' })).toBe(state);
    state = checked(editReducer(state, { type: 'undo' })!, 8);
    expect(state.steps.map((s) => s.result.solve_s)).toEqual([4, 5, 8]);
  });

  it('returns to the plan before every edit, and that can be redone', () => {
    let state = editReducer(checked(checked(begin(step(4)), 5), 6), { type: 'reset' })!;
    expect(state.draft.campaigns[0].days).toBe(4);
    expect(isEdited(state)).toBe(false);
    state = editReducer(state, { type: 'redo' })!;
    expect(state.draft.campaigns[0].days).toBe(5);
  });

  it('goes to a version that is still there, for the way back after everything was dropped', () => {
    let state = editReducer(checked(checked(begin(step(4)), 5), 6), { type: 'reset' })!;
    state = editReducer(state, { type: 'go', step: 2 })!;
    expect([state.draft.campaigns[0].days, isEdited(state)]).toEqual([6, true]);
    expect(editReducer(state, { type: 'go', step: 7 })).toBe(state);
  });

  it('makes no step of an edit that the plant rules turned back', () => {
    let state = checked(begin(step(4)), 5);
    state = editReducer(state, { type: 'show', draft: draft(9) })!;
    const back = checked(state, 5);                         // asked for 9, got 5 again
    expect(back.steps).toHaveLength(2);
    expect([back.draft.campaigns[0].days, back.checking]).toEqual([5, false]);
    expect(checked(state, 5, { latest: false }).draft.campaigns[0].days).toBe(9);
    expect(isEdited(checked(begin(step(4)), 4))).toBe(false);
  });

  it('puts the last checked version back when a drag is cancelled', () => {
    let state = checked(begin(step(4)), 5);
    state = editReducer(state, { type: 'show', draft: draft(9) })!;
    state = editReducer(state, { type: 'restore' })!;
    expect(state.draft.campaigns[0].days).toBe(5);
  });

  it('never forgets the plan before the edits', () => {
    let state = begin(step(4));
    for (let i = 0; i < 100; i += 1) state = checked(state, 5 + (i % 2));
    expect(state.steps).toHaveLength(60);
    expect(state.steps[0].result.solve_s).toBe(4);
  });

  it('keeps the plan on screen when the check fails', () => {
    const state = editReducer(begin(step(4)), { type: 'failed', error: 'offline' })!;
    expect([state.error, state.draft.campaigns[0].days]).toEqual(['offline', 4]);
  });
});
