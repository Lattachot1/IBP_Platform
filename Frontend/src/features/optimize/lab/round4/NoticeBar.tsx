import { useEffect } from 'react';
import { X } from 'lucide-react';

import type { Pick } from '../pick';

const SHOWN_MS = 12000;

/** A sentence about what just happened, over the lower edge of the screen, with the way back if there is one. */
export function NoticeBar({ pick: { notice, say }, raised }: {
  pick: Pick;
  /** something else is at the lower edge */
  raised: boolean;
}) {
  useEffect(() => {
    if (!notice || notice.stays) return;
    const timer = window.setTimeout(() => say(null), SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [notice, say]);
  return (
    <div className={`pointer-events-none fixed inset-x-3 z-50 flex justify-center ${raised ? 'bottom-[88px]' : 'bottom-4'}`} role="status">
      {notice && (
        <div className="pointer-events-auto flex max-w-xl items-center gap-3 rounded-xl bg-slate-900 py-2.5 pl-4 pr-2 text-sm leading-5 text-white shadow-xl">
          <span>{notice.text}</span>
          {notice.action && (
            <button type="button" className="shrink-0 rounded-md bg-white px-2.5 py-1 text-[13px] font-semibold text-slate-900 hover:bg-slate-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              onClick={() => { notice.action!.run(); say(null); }}>{notice.action.label}</button>
          )}
          <button type="button" aria-label="Close" className="shrink-0 rounded-md p-1.5 text-slate-300 hover:bg-slate-700 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white" onClick={() => say(null)}><X className="h-4 w-4" /></button>
        </div>
      )}
    </div>
  );
}
