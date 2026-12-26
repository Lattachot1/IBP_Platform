import type { ReactNode } from 'react';
import { CheckCircle2, Info, TriangleAlert, type LucideIcon } from 'lucide-react';

import { plural } from '@/lib/format';

import { effectText, effectsOf, tellScenario } from '../effects';
import { describe } from '../scenario';
import type { ScenarioSession } from '../ScenarioSession';
import type { Version } from './Comparison';

/** What the scenario comes down to, a sentence for each plan. */
export function Answers({ session, versions }: { session: ScenarioSession; versions: Version[] }) {
  const { scenario, kept, changesPlan } = session;
  const [current] = versions;
  const keptVersion = versions.find((v) => v.id === 'kept');
  const freshVersion = versions.find((v) => v.id === 'fresh');

  const lines: { icon: LucideIcon; tone: string; text: string }[] = [];
  if (keptVersion) {
    const { text, worse } = tellScenario(scenario, current, keptVersion);
    lines.push({
      icon: worse ? TriangleAlert : CheckCircle2, tone: worse ? 'text-amber-600' : 'text-emerald-600',
      text: changesPlan ? `If the schedule stays as it is: ${text}`
        : `${effectText(effectsOf(current.figures, keptVersion.figures)) || 'It makes no difference to the plan'}. The schedule and the orders stay the same.`,
    });
  }
  if (freshVersion) {
    const { text, worse } = tellScenario(scenario, current, freshVersion, { nothing: 'as good as the current plan' });
    const saved = keptVersion ? freshVersion.figures.onTime - keptVersion.figures.onTime : 0;
    lines.push({
      icon: worse ? Info : CheckCircle2, tone: worse ? 'text-ube-600' : 'text-emerald-600',
      text: `With a new plan: ${text}${saved > 0 ? ` Planning again saves ${plural(saved, 'order')}.` : ''}`,
    });
  }
  return (
    <div aria-live="polite">
      {lines.map(({ icon: Icon, tone, text }) => (
        <p key={text} className="mt-1.5 flex items-start gap-2 text-sm leading-6 text-slate-800"><Icon className={`mt-1 h-4 w-4 shrink-0 ${tone}`} aria-hidden="true" />{text}</p>
      ))}
      {kept?.error && <p role="alert" className="mt-1.5 text-sm text-rose-700">This could not be worked out: {kept.error}</p>}
    </div>
  );
}

export function Headline({ session, versions, actions }: { session: ScenarioSession; versions: Version[]; actions?: ReactNode }) {
  return (
    <div className="px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <h2 className="panel-title flex-[1_1_300px]">{describe(session.scenario, session.words!).join('; ') || 'Nothing is changed'}</h2>
        {actions}
      </div>
      {!session.isActive && <p className="panel-note">Every figure below is the current plan. Pick a question above, or move a lever: the plan is checked at once.</p>}
      <Answers session={session} versions={versions} />
    </div>
  );
}
