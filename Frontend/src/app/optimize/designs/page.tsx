'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Redo2, Undo2 } from 'lucide-react';

import { PageShell } from '@/components/PageShell';
import { Segmented } from '@/components/ui/Segmented';
import { BoardDesign } from '@/features/optimize/designs/BoardDesign';
import { CalendarDesign } from '@/features/optimize/designs/CalendarDesign';
import { FocusDesign } from '@/features/optimize/designs/FocusDesign';
import { PlanFigures, RulesBar } from '@/features/optimize/designs/parts';
import { PlantDesign } from '@/features/optimize/designs/PlantDesign';
import { QueueDesign } from '@/features/optimize/designs/QueueDesign';
import { RowsDesign } from '@/features/optimize/designs/RowsDesign';
import { useFocus } from '@/features/optimize/designs/useFocus';
import { WheelDesign } from '@/features/optimize/designs/WheelDesign';
import { usePlanSession } from '@/features/optimize/PlanSession';
import { useCurrentPlan } from '@/features/plans/CurrentPlan';

import '@/features/optimize/designs/designs.css';

const DESIGNS = {
  a: { label: 'A. Queue', Design: QueueDesign },
  b: { label: 'B. Wheel', Design: WheelDesign },
  c: { label: 'C. Plant', Design: PlantDesign },
  '4': { label: 'Gantt board', Design: BoardDesign },
  '1': { label: '1. Focus', Design: FocusDesign },
  '2': { label: '2. Product rows', Design: RowsDesign },
  '3': { label: '3. Calendar', Design: CalendarDesign },
};
type DesignId = keyof typeof DESIGNS;
const NEW: DesignId[] = ['a', 'b', 'c'];
const EARLIER: DesignId[] = ['4', '1', '2', '3'];

const isTyping = (target: EventTarget | null) => target instanceof HTMLElement && target.matches('input:not([type=radio]), textarea, select');

/** Ways the production plan page could work, side by side on the real plan. /optimize stays as it is. */
export default function PlanDesignsPage() {
  const session = usePlanSession();
  const { current } = useCurrentPlan();
  const focus = useFocus(session);
  const [design, setDesign] = useState<DesignId>('a');
  const { plan, edited, editor } = session;
  const { jump } = editor;

  // ?design=2 opens a design directly
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get('design');
    if (wanted && wanted in DESIGNS) setDesign(wanted as DesignId);
  }, []);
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

  function choose(id: DesignId) {
    setDesign(id);
    window.history.replaceState(null, '', `?design=${id}`);
  }
  const { Design } = DESIGNS[design];

  return (
    <PageShell
      title="Production plan, designs to choose from"
      description={<>Nothing is saved here. Your changes also show on the <Link href="/optimize" className="link">Production plan</Link> page.</>}
      actions={(
        <>
          <Segmented label="Design" options={NEW.map((id) => ({ id, label: DESIGNS[id].label }))} value={design} onChange={choose} />
          <select className="field py-1.5 text-[13px]" aria-label="Earlier designs" value={EARLIER.includes(design) ? design : ''} onChange={(event) => choose(event.target.value as DesignId)}>
            <option value="" disabled>Earlier designs</option>
            {EARLIER.map((id) => <option key={id} value={id}>{DESIGNS[id].label}</option>)}
          </select>
        </>
      )}
      usesPlanningData
    >
      {plan ? (
        <div className="space-y-4">
          <PlanFigures session={session} rules={EARLIER.includes(design) && design !== '4'}>
          <div className="flex items-center gap-1.5">
            <button type="button" className="btn btn-sm" disabled={plan.at === 0} onClick={() => jump('undo')} title="Ctrl+Z"><Undo2 className="h-3.5 w-3.5" aria-hidden="true" />Undo</button>
            <button type="button" className="btn btn-sm" disabled={plan.at >= plan.steps.length - 1} onClick={() => jump('redo')} title="Ctrl+Y"><Redo2 className="h-3.5 w-3.5" aria-hidden="true" />Redo</button>
            <button type="button" className="btn btn-sm" disabled={!edited} onClick={() => jump('reset')}>Discard changes</button>
          </div>
          </PlanFigures>
          <Design session={session} focus={focus} />
          {NEW.includes(design) && <RulesBar session={session} />}
        </div>
      ) : (
        <p className="card px-5 py-4 text-sm text-slate-700">
          {current.status === 'none' ? 'There is no plan yet. Make one on the Production plan page first.'
            : current.status === 'offline' ? `The plan could not be loaded: ${current.error}`
              : current.status === 'broken' ? `The current plan cannot be opened: ${current.problem}`
                : 'Loading the plan'}
        </p>
      )}
    </PageShell>
  );
}
