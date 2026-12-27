import { useEffect, useState, type ComponentType, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowLeft, CalendarPlus, Redo2, Save, Undo2 } from 'lucide-react';

import { PageShell } from '@/components/PageShell';
import { useCurrentPlan } from '@/features/plans/CurrentPlan';
import { figuresOf } from '@/features/plans/figures';
import { SavePlanDialog } from '@/features/plans/SavePlanDialog';
import { SavedPlansMenu } from '@/features/plans/SavedPlansMenu';
import { addDays } from '@/lib/dates';
import { formatDay, formatMonth, plural } from '@/lib/format';

import { PlanFigures, RulesBar } from '../designs/parts';
import { PlanInputs } from '../PlanInputs';
import type { PlanSession } from '../PlanSession';
import type { Pick } from './pick';
import { NoticeBar } from './round3/NoticeBar';

const isTyping = (target: EventTarget | null) => target instanceof HTMLElement && target.matches('input:not([type=range]):not([type=radio]), textarea, select');

/** Undo and redo from the keyboard, wherever the pointer is. */
export function useUndoKeys(session: PlanSession, jump: PlanSession['editor']['jump'] = session.editor.jump) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || isTyping(event.target)) return;
      const key = event.key.toLowerCase();
      if (key !== 'z' && key !== 'y') return;
      event.preventDefault();
      jump(key === 'y' || event.shiftKey ? 'redo' : 'undo');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [jump]);
}

/** Name, period and state of the plan on the page. */
export function usePlanTitle(session: PlanSession) {
  const { plan, origin, edited } = session;
  const { current } = useCurrentPlan();
  const result = plan?.result;
  const last = result && addDays(result.start_date, result.horizon_days - 1);
  return {
    current,
    name: origin?.saved?.name ?? 'New plan',
    period: result ? `${formatDay(result.start_date)} to ${formatDay(last!)}` : '',
    suggestedName: result ? `Plan ${formatMonth(result.start_date)} to ${formatMonth(last!)}` : '',
    chip: !origin ? null
      : edited ? { text: 'Changed, not saved', className: 'bg-amber-100 text-amber-900' }
        : !origin.saved ? { text: 'Not saved', className: 'bg-amber-100 text-amber-900' }
          : origin.saved.plan_id === (current.status === 'ready' ? current.plan.plan_id : null) ? { text: 'Current plan', className: 'bg-ube-600 text-white' }
            : { text: 'Not the current plan', className: 'bg-slate-200 text-slate-800' },
  };
}

/** A design as a whole page: it opens, saves and makes plans like the production plan page does. */
export function LabFrame({ session, pick, back, ownRules, Top, tells, children }: {
  session: PlanSession;
  pick: Pick;
  /** the way back to the tree; a test person does not get it */
  back: ReactNode;
  /** the design shows broken rules itself */
  ownRules: boolean;
  /** the figures with today's facts and the receipt of the changes */
  Top?: ComponentType<{ session: PlanSession; pick: Pick; children?: ReactNode }>;
  /** it says what just happened, and offers the way back after "Discard changes" */
  tells?: boolean;
  children: ReactNode;
}) {
  const { plan, origin, edited, unsaved, editor, previous, solving } = session;
  const { current, name, period, suggestedName, chip } = usePlanTitle(session);
  const [inputs, setInputs] = useState(false);
  const [saving, setSaving] = useState(false);
  useUndoKeys(session);
  const first = !origin && current.status === 'none';
  function discard() {
    const { at } = plan!;
    editor.jump('reset');
    if (tells) pick.say({ text: `${plural(at, 'change')} discarded.`, action: { label: at === 1 ? 'Bring it back' : 'Bring them back', run: () => editor.goTo(at) } });
  }
  const undo = plan && (
    <div className="flex items-center gap-1.5">
      <button type="button" className="btn" disabled={plan.at === 0} onClick={() => editor.jump('undo')} title="Undo (Ctrl+Z)"><Undo2 className="h-4 w-4" aria-hidden="true" />Undo</button>
      <button type="button" className="btn" disabled={plan.at === plan.steps.length - 1} onClick={() => editor.jump('redo')} title="Redo (Ctrl+Y)"><Redo2 className="h-4 w-4" aria-hidden="true" />Redo</button>
      <button type="button" className="btn" disabled={!edited} onClick={discard}>Discard changes</button>
    </div>
  );
  return (
    <PageShell
      title="Production plan"
      description={plan ? (
        <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-medium text-slate-900">{name}</span>
          <span>{period}</span>
          {chip && <span className={`chip ${chip.className}`}>{chip.text}</span>}
          {back}
        </span>
      ) : 'Which grade runs when, and what that means for the orders.'}
      actions={(
        <>
          {previous && !solving && <button type="button" className="btn" onClick={session.backToPrevious}><ArrowLeft className="h-4 w-4" aria-hidden="true" />Back to the plan before</button>}
          <button type="button" className="btn" aria-expanded={inputs} onClick={() => setInputs(!inputs)}><CalendarPlus className="h-4 w-4" aria-hidden="true" />New plan</button>
          <SavedPlansMenu openId={origin?.saved?.plan_id ?? null} unsaved={unsaved} onOpen={session.openSaved} />
          {plan && <button type="button" className={`btn ${unsaved ? 'btn-primary' : ''}`} disabled={!unsaved || plan.checking} onClick={() => setSaving(true)}><Save className="h-4 w-4" aria-hidden="true" />Save plan</button>}
        </>
      )}
      usesPlanningData
    >
      <div className="space-y-4">
        {(inputs || solving || first || session.problem) && <PlanInputs session={session} open={inputs || first} onToggle={() => setInputs(!inputs)} />}
        {plan ? (
          <>
            {Top ? <Top session={session} pick={pick}>{undo}</Top> : <PlanFigures session={session} rules={false}>{undo}</PlanFigures>}
            {children}
            {!ownRules && !Top && <RulesBar session={session} />}
          </>
        ) : <p className="card px-5 py-4 text-sm text-slate-600">{current.status === 'offline' ? `The plan could not be loaded: ${current.error}` : 'Loading the plan'}</p>}
      </div>
      {tells && <NoticeBar pick={pick} />}
      {saving && plan && <SavePlanDialog suggestedName={suggestedName} conflicts={figuresOf(plan.result, null).conflicts} makeCurrent={Top && current.status === 'ready' ? false : undefined} onSave={session.save} onClose={() => setSaving(false)} />}
    </PageShell>
  );
}

export const BackToTree = ({ id }: { id: string }) => <Link href="/optimize/lab" className="link text-xs">Design {id}, see the tree</Link>;
