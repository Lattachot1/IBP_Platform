import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

import { useGanttDrag } from '../gantt/useGanttDrag';
import { campaignAt, campaignStarts, moveCampaign, normalize, removeCampaign, type Draft } from '../manualPlan';
import type { PlanSession } from '../PlanSession';
import { mostUrgent, setLength } from './productView';

/** The product, and the run of it, that the page is about. */
export function useFocus(session: PlanSession) {
  const { plan, grades, editor, origin } = session;
  const [campaign, setCampaign] = useState<number | null>(null);
  const [group, setGroup] = useState<string | null>(null);
  const opened = useRef<unknown>(null);

  // another plan: start with the product that has the most late orders
  useEffect(() => {
    if (!plan || opened.current === origin) return;
    opened.current = origin;
    const first = mostUrgent(plan.result, grades.map((g) => g.id));
    const at = plan.draft.campaigns.findIndex((c) => c.grade === first);
    setGroup(first);
    setCampaign(at < 0 ? null : at);
  }, [plan, origin, grades]);

  const draft = plan?.draft;
  const run = campaign === null ? undefined : draft?.campaigns[campaign];

  /** after an undo the run on show may be another product's: take the nearest one of the product */
  function runOnShow(): number | null {
    if (campaign === null || !draft) return null;
    if (run && run.grade === group) return campaign;
    const mine = draft.campaigns.flatMap((c, i) => (c.grade === group ? [i] : []));
    return mine.sort((a, b) => Math.abs(a - campaign) - Math.abs(b - campaign))[0] ?? null;
  }

  function selectRun(index: number | null, of: Draft | undefined = draft) {
    setCampaign(index);
    if (index !== null && of?.campaigns[index]) setGroup(of.campaigns[index].grade);
  }

  function show(index: number | null, id: string) {
    setCampaign(index);
    setGroup(id);
  }

  function selectGroup(id: string) {
    setGroup(id);
    const at = draft!.campaigns.findIndex((c) => c.grade === id);
    setCampaign(at < 0 ? null : at);
  }

  /** Make a change and stay on the run that covers `day`. `asIs`: its cleanings and reactors are worked out already. */
  function change(next: Draft, day: number, asIs = false) {
    const done = normalize(next);
    selectRun(campaignAt(done, day), done);
    editor.commit(done, asIs);
  }

  function onKey(event: KeyboardEvent<HTMLElement>, index: number) {
    const start = campaignStarts(draft!)[index];
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (step && event.shiftKey) {
      const moved = moveCampaign(draft!, index, index + step);
      if (moved !== draft) change(moved, campaignStarts(moved)[index + step]);
    } else if (step) {
      change(setLength(draft!, index, draft!.campaigns[index].days + step), start);
    } else if (event.key === 'Delete' && draft!.campaigns.length > 1) {
      change(removeCampaign(draft!, index), Math.max(0, start - 1));
    } else if (event.key === 'Enter' || event.key === ' ') {
      selectRun(index);
    } else {
      return;
    }
    event.preventDefault();
  }

  return {
    /** index of the run on show; null when the plan makes none of the product, or a product as a whole is on show */
    campaign: runOnShow(),
    group: group ?? grades[0]?.id ?? '',
    show,
    selectRun,
    selectGroup,
    change,
    onKey,
  };
}

export type Focus = ReturnType<typeof useFocus>;

/** Dragging runs. The product in hand is on show from the first touch, wherever it goes. */
export function useRunDrag(session: PlanSession, focus: Focus, dayW: number) {
  const draft = session.plan!.draft;
  const inHand = useRef('');
  const gantt = useGanttDrag({ draft, dayW, shift: false, editor: session.editor, onSelect: (index) => focus.show(index, inHand.current) });
  const begin: typeof gantt.begin = (event, kind, index) => {
    if (event.button === 0) {
      inHand.current = draft.campaigns[index].grade;
      focus.show(index, inHand.current);
    }
    gantt.begin(event, kind, index);
  };
  return { drag: gantt.drag, begin };
}

export type RunDrag = ReturnType<typeof useRunDrag>;
