import { useState } from 'react';
import Link from 'next/link';

import { plural } from '@/lib/format';

import type { DecisionLog } from '../decisionLog';
import type { Issue } from '../issues';

/** The most urgent ones; the rest comes on demand. */
const SHOWN = 5;

/** What has to be decided, by whom, and what was said about it. */
export function Decisions({ issues, log }: { issues: Issue[]; log: DecisionLog }) {
  const [all, setAll] = useState(false);
  const open = issues.filter((issue) => !log.about(issue.id).done).length;
  return (
    <section className="card overflow-hidden" aria-label="Decisions">
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pb-3 pt-4">
        <div>
          <h2 className="panel-title">To decide</h2>
          <p className="panel-note">Worked out from the plan, the most urgent first. Check marks and notes stay in this browser and go into the board brief.</p>
        </div>
        <span className="text-[13px] text-slate-600">{open ? `${plural(open, 'matter')} open` : issues.length ? 'All discussed' : ''}</span>
      </div>
      {!issues.length && <p className="border-t border-slate-200 px-5 py-4 text-sm text-slate-600">Nothing in this plan needs a decision.</p>}
      <ul className="divide-y divide-slate-100 border-t border-slate-200">
        {issues.slice(0, all ? undefined : SHOWN).map((issue) => {
          const { done, note } = log.about(issue.id);
          return (
            <li key={issue.id} className={`grid gap-x-5 gap-y-2 px-5 py-3.5 md:grid-cols-[104px_minmax(0,1fr)_minmax(0,300px)] ${done ? 'bg-slate-50' : ''}`}>
              <span className="text-[13px] font-medium text-slate-600 md:pt-0.5">{issue.owner}</span>
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-slate-900">{issue.title}</h3>
                <p className="mt-0.5 text-[13px] leading-5 text-slate-600">{issue.detail}</p>
                <p className="mt-1 text-[13px] leading-5 text-slate-900">{issue.decision} <Link href={issue.href} className="link">{issue.link}</Link></p>
              </div>
              <div className="flex items-start gap-3">
                <label className="flex items-center gap-2 whitespace-nowrap pt-1.5 text-[13px] text-slate-700">
                  <input type="checkbox" className="h-4 w-4 accent-ube-600" checked={done} onChange={(e) => log.write(issue.id, { done: e.target.checked })} aria-label={`Discussed: ${issue.title}`} />Discussed
                </label>
                <input
                  type="text" className="field min-w-0 flex-1 !px-2.5 !py-1.5 !text-[13px]" placeholder="Note" value={note} maxLength={300}
                  aria-label={`Note: ${issue.title}`} onChange={(e) => log.write(issue.id, { note: e.target.value })}
                />
              </div>
            </li>
          );
        })}
      </ul>
      {issues.length > SHOWN && (
        <div className="border-t border-slate-100 px-5 py-3"><button type="button" className="link text-[13px]" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show ${issues.length - SHOWN} more`}</button></div>
      )}
    </section>
  );
}
