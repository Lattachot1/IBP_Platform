import { useEffect, useState } from 'react';

import { judgeChoices, type ChoiceAnswer, type PlanChoice, type ReadyPlan } from '@/features/plans/api';
import { figuresOf } from '@/features/plans/figures';
import { ApiError } from '@/lib/apiError';

import type { PlanSession } from '../PlanSession';
import type { PlanRequest } from '../types';
import { useToday } from './pick';

/** choices in one question; the ones that are searched for longer are asked one by one, and show up one by one */
const TOGETHER = 3;
/** questions at a time, from the whole page: the check of a change must not wait long behind them */
const AT_ONCE = 2;
const PAUSE_MS = 120;
/** a question without an answer is asked again after this time */
const AGAIN_MS = 4000;

type Job = () => Promise<void>;
const line: Job[] = [];
/** what is in the planner's hand does not wait for a place either */
const urgent: Job[] = [];
let asking = 0;

function goOn() {
  while (asking < AT_ONCE ? urgent.length + line.length : asking < AT_ONCE + 1 && urgent.length) {
    asking += 1;
    void (urgent.shift() ?? line.shift())!().finally(() => { asking -= 1; goOn(); });
  }
}

/** Answers stay as long as the plan is open: after an undo they are there at once. Null: on its way. */
const known = new WeakMap<PlanRequest, Map<string, ChoiceAnswer | null>>();

function answersFor(request: PlanRequest): Map<string, ChoiceAnswer | null> {
  if (!known.has(request)) known.set(request, new Map());
  return known.get(request)!;
}

const NOT_POSSIBLE: ChoiceAnswer = { orders_on_time: 0, late_tons: 0, breaks: [], plans: [] };

/** every part of the page that waits for answers; one part may have asked for what another one shows */
const waiting = new Set<() => void>();

const breaksRules = (step: { result: { checks: { level: string }[] } }) => step.result.checks.some((c) => c.level === 'conflict');

/** The first day of the plan that can still be changed. */
export const useFirstDay = (session: PlanSession): number => {
  const today = useToday(session);
  return today === null ? 0 : today + 1;
};

/** What a choice does, compared with the plan on screen. */
export interface Outcome {
  /** orders on time, more (+) or fewer (-) than now */
  onTime: number;
  /** and in total */
  total: number;
  lateTons: number;
  /** what it leads to: a plan that keeps the plant rules. Null: there is none with this choice */
  plan: ReadyPlan | null;
  /** all of them, the best for the orders first, the fewest changes last */
  plans: ReadyPlan[];
  /** rules the choice breaks as it is */
  breaks: string[];
}

/**
 * Works out choices on the backend while the planner is still looking at them,
 * the first ones first. A choice without an answer yet is missing.
 * `first`: before everything else that waits, for what is in the planner's hand.
 */
export function useChoices<K extends string>(session: PlanSession, choices: Partial<Record<K, PlanChoice>>, { most = 1, seconds = 0, first = false } = {}): Partial<Record<K, Outcome>> {
  const { plan, origin } = session;
  const [, redraw] = useState(0);
  const [tries, setTries] = useState(0);
  const firstDay = useFirstDay(session);
  const request = origin?.request ?? null;
  /** a drag or a check is going on: wait for the plan it ends with */
  const settled = !!plan && !plan.checking && plan.result === plan.steps[plan.at].result;
  const sound = plan?.steps.slice(0, plan.at + 1).reverse().find((step) => !breaksRules(step)) ?? plan?.steps[0];
  const frame = settled ? JSON.stringify({ draft: plan.draft, before: sound!.draft.campaigns, first_day: Math.min(firstDay, plan.result.days.length - 1), most, seconds }) : '';
  const entries = Object.entries(choices) as [K, PlanChoice][];
  const texts = entries.map(([, choice]) => JSON.stringify(choice));
  const wanted = texts.join('\n');

  useEffect(() => {
    const heard = () => redraw((n) => n + 1);
    waiting.add(heard);
    return () => { waiting.delete(heard); };
  }, []);

  useEffect(() => {
    if (!frame || !request || !wanted) return;
    const answers = answersFor(request);
    const open = Array.from(new Set(wanted.split('\n'))).filter((text) => !answers.has(frame + text));
    const together = seconds || first ? 1 : TOGETHER;
    const jobs = Array.from({ length: Math.ceil(open.length / together) }, (_, i): Job => {
      const mine = open.slice(i * together, (i + 1) * together);
      return async () => {
        const asked = mine.filter((text) => !answers.has(frame + text));
        if (!asked.length) return;
        asked.forEach((text) => answers.set(frame + text, null));
        try {
          const reply = await judgeChoices(request, { ...JSON.parse(frame), choices: asked.map((text) => JSON.parse(text)) });
          asked.forEach((text, n) => answers.set(frame + text, reply.choices[n]));
        } catch (error) {
          // refused: it does not fit this plan. Everything else may work in a moment
          const refused = error instanceof ApiError && error.status < 500;
          asked.forEach((text) => { if (refused) answers.set(frame + text, NOT_POSSIBLE); else answers.delete(frame + text); });
          if (!refused) window.setTimeout(() => setTries((n) => n + 1), AGAIN_MS);
        }
        waiting.forEach((heard) => heard());
      };
    });
    const queue = first ? urgent : line;
    const timer = window.setTimeout(() => { queue.push(...jobs); goOn(); }, PAUSE_MS);
    return () => {
      window.clearTimeout(timer);
      jobs.forEach((job) => { const at = queue.indexOf(job); if (at >= 0) queue.splice(at, 1); });
    };
  }, [frame, wanted, request, seconds, first, tries]);

  if (!frame || !request) return {};
  const answers = answersFor(request);
  const now = figuresOf(plan!.result, null);
  const out: Partial<Record<K, Outcome>> = {};
  entries.forEach(([key], i) => {
    const answer = answers.get(frame + texts[i]);
    if (!answer) return;
    const [best] = answer.plans;
    const { orders_on_time: total, late_tons: late } = best ?? answer;
    out[key] = { onTime: total - now.onTime, total, lateTons: late - now.lateTons, plan: best ?? null, plans: answer.plans, breaks: answer.breaks };
  });
  return out;
}

/** The best of some choices for the orders; of equals the one that changes the fewest days, then the first. */
export function bestOf<K>(outcomes: [K, Outcome | undefined][]): [K, Outcome] | null {
  const ready = outcomes.filter((entry): entry is [K, Outcome] => !!entry[1]?.plan);
  return ready.sort(([, a], [, b]) => b.onTime - a.onTime || Math.round(a.lateTons) - Math.round(b.lateTons) || a.plan!.days_changed - b.plan!.days_changed)[0] ?? null;
}
