import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';

/** A card that opens on a click, for what only some readers need. */
export function Details({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <details className="card group overflow-hidden">
      <summary className="flex cursor-pointer list-none items-start gap-2.5 px-5 py-4 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ube-600 [&::-webkit-details-marker]:hidden">
        <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-slate-500 transition-transform group-open:rotate-90" aria-hidden="true" />
        <span>
          <span className="panel-title block">{title}</span>
          {note && <span className="panel-note block">{note}</span>}
        </span>
      </summary>
      <div className="border-t border-slate-200">{children}</div>
    </details>
  );
}
