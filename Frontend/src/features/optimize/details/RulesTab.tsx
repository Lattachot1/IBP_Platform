import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';

import type { CheckItem, OptimizeResult } from '../types';

const MARK = {
  conflict: { Icon: XCircle, className: 'text-rose-700', name: 'Broken' },
  warn: { Icon: AlertTriangle, className: 'text-amber-700', name: 'Note' },
  ok: { Icon: CheckCircle2, className: 'text-emerald-700', name: 'Kept' },
};
const ORDER: CheckItem['level'][] = ['conflict', 'warn', 'ok'];

/** Every plant rule and whether the plan keeps it. What the plan does for the orders is on the other tabs. */
export function RulesTab({ result }: { result: OptimizeResult }) {
  const checks = result.checks.filter((check) => check.about !== 'demand').sort((a, b) => ORDER.indexOf(a.level) - ORDER.indexOf(b.level));
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
      <section className="card px-5 py-4" aria-label="Plant rules">
        <h2 className="panel-title">Plant rules</h2>
        <ul className="mt-3 space-y-2.5 text-sm text-slate-700">
          {checks.map((check) => {
            const { Icon, className, name } = MARK[check.level];
            return (
              <li key={check.text} className="flex gap-2.5">
                <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${className}`} aria-label={name} />
                <span className={check.level === 'conflict' ? 'font-medium text-rose-800' : ''}>{check.text}</span>
              </li>
            );
          })}
        </ul>
      </section>
      <section className="card px-5 py-4" aria-label="Assumptions">
        <h2 className="panel-title">Assumptions</h2>
        <p className="panel-note">Those marked as pending still need an answer from production.</p>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-slate-700">
          {result.assumptions.map((text) => <li key={text}>{text}</li>)}
        </ul>
      </section>
    </div>
  );
}
