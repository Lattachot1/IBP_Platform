import { useState } from 'react';

import type { PlanSession } from '../../PlanSession';
import { Orders } from '../Orders';
import { Aside } from './Aside';
import type { Tools } from './drags';
import { RunsTable } from './RunsTable';
import { SidePanel } from './SidePanel';

/** The plan as a list with dates. A click on a line opens the same panel as in the other views. */
export function List({ session, tools }: { session: PlanSession; tools: Tools }) {
  const { pick } = tools;
  const [aim, setAim] = useState<number | null>(null);
  const shown = pick.all ? null : pick.group;
  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_352px] xl:grid-rows-[auto_1fr]">
      <RunsTable session={session} tools={tools} />
      <Aside><SidePanel session={session} tools={tools} day={aim} onDay={setAim} /></Aside>
      <section className="card min-w-0 px-5 py-4" aria-label={pick.all ? 'Orders of all products' : 'Orders of the product'}><Orders key={shown} session={session} group={shown} most={9} wide /></section>
    </div>
  );
}
