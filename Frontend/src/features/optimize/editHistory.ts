/** Undo and redo for a plan edited by hand, and what is on screen in between. Pure functions. */

import { normalize, samePlan, type Draft } from './manualPlan';
import type { OptimizeResult } from './types';

export interface Step {
  draft: Draft;
  /** the figures of the draft */
  result: OptimizeResult;
}

export interface EditState {
  /** every checked version; the first is the plan before any edit */
  steps: Step[];
  at: number;
  /** on screen; ahead of steps[at] while the planner drags or a check runs */
  draft: Draft;
  /** figures of the draft, or of the last version checked */
  result: OptimizeResult;
  checking: boolean;
  error: string | null;
}

export type EditAction =
  | { type: 'open'; step: Step }
  | { type: 'show'; draft: Draft }
  | { type: 'check' }
  /** the answer for `step`; `latest` unless the planner has gone on since */
  | { type: 'checked'; step: Step; keep: boolean; latest: boolean }
  | { type: 'failed'; error: string }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'reset' }
  | { type: 'go'; step: number }
  /** drop what is on screen for the last checked version */
  | { type: 'restore' };

const MOST_STEPS = 60;

const at = (state: EditState, index: number): EditState => ({
  ...state, at: index, draft: state.steps[index].draft, result: state.steps[index].result, checking: false, error: null,
});

export const begin = (step: Step): EditState => ({
  steps: [step], at: 0, draft: step.draft, result: step.result, checking: false, error: null,
});

export function editReducer(state: EditState | null, action: EditAction): EditState | null {
  if (action.type === 'open') return begin(action.step);
  if (!state) return state;
  switch (action.type) {
    case 'show':
      return { ...state, draft: action.draft };
    case 'check':
      return { ...state, checking: true };
    case 'checked': {
      const step = { draft: normalize(action.step.draft), result: action.step.result };
      // the plant rules put everything back where it was: there is nothing to undo or to save
      if (action.keep && samePlan(step.result, state.steps[state.at].result)) {
        return action.latest ? at(state, state.at) : { ...state, result: state.steps[state.at].result, error: null };
      }
      // the first step always stays: it is what the edits are compared with
      const [first, ...later] = state.steps.slice(0, state.at + 1);
      const steps = action.keep ? [first, ...later.slice(-(MOST_STEPS - 2)), step] : state.steps;
      return {
        ...state,
        steps,
        at: action.keep ? steps.length - 1 : state.at,
        result: step.result,
        draft: action.latest ? step.draft : state.draft,
        checking: !action.latest,
        error: null,
      };
    }
    case 'failed':
      return { ...state, checking: false, error: action.error };
    case 'undo':
      return state.at > 0 ? at(state, state.at - 1) : state;
    case 'redo':
      return state.at < state.steps.length - 1 ? at(state, state.at + 1) : state;
    case 'reset':
      return at(state, 0);
    case 'go':
      return state.steps[action.step] ? at(state, action.step) : state;
    case 'restore':
      return at(state, state.at);
  }
}

export const isEdited = (state: EditState | null) => !!state && state.at > 0;
