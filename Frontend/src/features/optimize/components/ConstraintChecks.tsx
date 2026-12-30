import type { OptimizePlan } from '../useOptimizePlan';
import type { OptimizeResult } from '../types';

// Rule check results of the plan on screen
export function ConstraintChecks({ plan, view }: { plan: OptimizePlan; view: OptimizeResult }) {
  const { editing, manual } = plan;
  const passed = view.checks.filter(c => c.level === 'ok');
  const issues = [...view.checks.filter(c => c.level === 'conflict'), ...view.checks.filter(c => c.level === 'warn')];
  const status = editing && manual?.checking ? 'Checking…'
    : editing && manual?.error ? 'Could not verify this edit.'
    : !view.checks.length ? 'No check results available.' : null;
  return (
    <section className="opt-panel" aria-label="Constraint check results">
      <h2 className="opt-ph">Constraint checks{editing ? ' — hand-edited plan' : ''}</h2>
      {status ? <p role="status">{status}</p> : <>
        {issues.length > 0 && <ul className="opt-checks" style={{ gridTemplateColumns: '1fr' }}>
          {issues.map((c, i) => (
            <li key={i}>
              <strong className={`opt-mk ${c.level}`}>{c.level === 'conflict' ? 'Conflict' : 'Warning'}</strong>
              <span>{c.text}</span>
            </li>
          ))}
        </ul>}
        {passed.length > 0 && <details className="opt-details">
          <summary>{issues.length ? `Passed checks (${passed.length})` : `All ${passed.length} ${passed.length === 1 ? 'check' : 'checks'} passed`}</summary>
          <ul className="opt-checks">
            {passed.map((c, i) => <li key={i}><span className="opt-mk ok" aria-hidden="true">✓</span>{c.text}</li>)}
          </ul>
        </details>}
      </>}
    </section>
  );
}
