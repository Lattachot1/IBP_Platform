import { figuresOf } from '@/features/plans/figures';
import { plural } from '@/lib/format';

import { Layer, type Anchor } from '../../designs/Layer';
import type { PlanSession } from '../../PlanSession';
import { useChoices } from '../useChoices';
import { Waiting, moreOrFewer } from './choices';
import { isKept, undoneWords } from './held';
import { PlanOption } from './PlanOption';
import { otherLosses, type AskedChange, type Planner } from './usePlanner';

/** The panel beside the plan: the card stands next to it. */
function besidePanel(): Anchor {
  const { left, right, top } = document.querySelector('[aria-label="Details"]')!.getBoundingClientRect();
  return { left, right, top: Math.max(0, top), bottom: window.innerHeight };
}

/**
 * Before a change that costs other runs something, or takes back what the
 * planner has set: the plan it leads to, and the one that lets go of what was set before.
 */
export function Ways({ session, planner, asked: { edit, to } }: { session: PlanSession; planner: Planner; asked: AskedChange }) {
  const { grades, plan } = session;
  const { result } = plan!;
  const held = edit.choice.held ?? [];
  const { free } = useChoices(session, held.length ? { free: { ...edit.choice, held: [] } } : {}, { first: true });
  const looking = held.length > 0 && !free;
  const now = figuresOf(result, null).onTime;
  const other = free?.plan && JSON.stringify(free.plan.draft.campaigns) !== JSON.stringify(to.draft.campaigns) ? free.plan : null;
  const ways = [
    { plan: to, title: !other ? undefined : to.undoes?.length ? 'Keeps as much as possible of what you have set' : 'Keeps what you have set' },
    ...(other ? [{ plan: other, title: other.days_changed < to.days_changed ? 'Changes fewer days' : 'Lets go of what you have set' }] : []),
  ];
  return (
    <Layer anchor={besidePanel()} name="ways" label="Other runs change, too" width={560} onClose={planner.leave}
      head={<h2 className="text-base font-semibold text-slate-900">This changes more than you asked for</h2>}>
      <p className="mb-3 text-[13px] leading-5 text-slate-700">Nothing is changed yet. {other ? 'These are the best plans for the orders that were found. Choose one, or leave the plan as it is.' : 'This is the best plan for the orders that was found.'}</p>
      <ul className="divide-y divide-slate-200">
        {ways.map((way, i) => (
          <PlanOption key={i} session={session} plan={way.plan} title={way.title} primary={i === 0}
            compared={`${moreOrFewer(way.plan.orders_on_time - now)}. ${plural(way.plan.days_changed, 'day')} of the plan ${way.plan.days_changed === 1 ? 'changes' : 'change'}`}
            undone={held.filter((run) => !isKept(way.plan.draft.campaigns, run)).map((run) => undoneWords(result, way.plan.draft.campaigns, run, grades))}
            losses={otherLosses(session, edit, way.plan)}
            onUse={() => planner.take(edit, way.plan, true)} />
        ))}
      </ul>
      {looking && <p className="mt-3 flex items-center gap-3 border-t border-slate-200 pt-3 text-[13px] text-slate-700" role="status"><Waiting className="h-3 w-16" />Looking for another way</p>}
      <button type="button" className="btn mt-4 w-full" onClick={planner.leave}>Leave the plan as it is</button>
    </Layer>
  );
}
