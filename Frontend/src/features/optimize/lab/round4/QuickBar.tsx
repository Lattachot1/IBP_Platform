import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CalendarDays, ChevronDown, Minus, Plus, X } from 'lucide-react';

import { plural } from '@/lib/format';

import { dispOf, gradeColor } from '../../grades';
import { campaignStarts } from '../../manualPlan';
import type { PlanSession } from '../../PlanSession';
import { useFirstDay } from '../useChoices';
import { dates } from '../words';
import type { Tools } from './drags';
import { aboutRun } from './useDays';

/** px of the panel that have to be on the screen before its buttons are */
const BUTTONS_AT = 240;
const panel = () => document.querySelector('[aria-label="Details"]');

/** On a narrow screen the panel with the buttons is below the plan: is it still out of sight? */
function usePanelBelow(): boolean {
  const [below, setBelow] = useState(false);
  useEffect(() => {
    const look = () => setBelow((panel()?.getBoundingClientRect().top ?? 0) > window.innerHeight - BUTTONS_AT);
    look();
    window.addEventListener('scroll', look, { passive: true });
    window.addEventListener('resize', look);
    return () => { window.removeEventListener('scroll', look); window.removeEventListener('resize', look); };
  });
  return below;
}

/** Is there something in the planner's hand whose buttons are out of sight? Only for what was chosen by hand, not for what the page opens with. */
export function useQuickBar({ pick }: Tools) {
  const about = `${pick.group}${aboutRun(pick.campaign, pick.cleaning)}`;
  const [opened, setOpened] = useState(about);
  const below = usePanelBelow();
  const touched = useRef(false);
  useEffect(() => {
    const touch = () => { touched.current = true; };
    window.addEventListener('pointerdown', touch, true);
    window.addEventListener('keydown', touch, true);
    return () => { window.removeEventListener('pointerdown', touch, true); window.removeEventListener('keydown', touch, true); };
  }, []);
  // the page may still settle on another run by itself
  useEffect(() => { if (!touched.current) setOpened(about); }, [about]);
  return { shown: below && !pick.overview && about !== opened && (pick.campaign !== null || !!pick.cleaning), close: () => setOpened(about) };
}

/** The most used buttons of the panel, at the lower edge of the screen as long as the panel is out of sight. */
export function QuickBar({ session, tools: { pick, days: choice, lengths }, onClose }: { session: PlanSession; tools: Tools; onClose: () => void }) {
  const { grades } = session;
  const { draft, result } = session.plan!;
  const firstDay = useFirstDay(session);
  const more = () => panel()?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const run = pick.cleaning ? null : draft.campaigns[pick.campaign!];
  const start = run ? campaignStarts(draft)[pick.campaign!] : choice.now;
  const waiting = lengths.hand.dropped || choice.hand.dropped;
  const step = (by: 1 | -1, label: string, icon: ReactNode) => {
    const days = run!.days + by;
    return (
      <button type="button" className="icon-btn h-11 w-11 rounded-full border-slate-400 text-slate-900" aria-label={label} disabled={lengths.over || days < lengths.least || days > lengths.most}
        onClick={() => lengths.hand.drop(days, { toward: by })}>{icon}</button>
    );
  };
  return (
    <section aria-label="Change it here" className="fixed inset-x-3 bottom-3 z-30 mx-auto flex max-w-2xl items-center gap-2 rounded-2xl border border-slate-300 bg-white py-2 pl-3 pr-1.5 shadow-[0_12px_36px_rgba(15,23,42,0.28)] print:hidden">
      <span className="w-1.5 shrink-0 self-stretch rounded-full" style={{ background: run ? gradeColor(run.grade) : '#64748b' }} aria-hidden="true" />
      <p role="status" className={`min-w-0 flex-1 text-[13px] leading-[18px] text-slate-700 ${waiting ? 'animate-pulse motion-reduce:animate-none' : ''}`}>
        <span className="block font-semibold text-slate-900">{run ? `${dispOf(run.grade, grades)}, ${plural(lengths.hand.at ?? run.days, 'day')}` : `Cleaning of ${pick.cleaning!.pair}`}</span>
        {waiting ? 'Working it out' : start !== null && dates(result, start, start + (run ? run.days : choice.length) - 1)}
      </p>
      {run && step(-1, 'One day shorter', <Minus className="h-5 w-5" />)}
      {run && step(1, 'One day longer', <Plus className="h-5 w-5" />)}
      <button type="button" className={`btn h-11 ${run ? 'max-sm:hidden' : ''}`} disabled={start === null || start < firstDay} onClick={() => choice.start(run ? 'move' : 'clean')}><CalendarDays className="h-4 w-4" aria-hidden="true" />Move</button>
      <button type="button" className="btn h-11" onClick={more}>More<ChevronDown className="h-4 w-4" aria-hidden="true" /></button>
      <button type="button" className="icon-btn h-9 w-9 border-transparent" aria-label="Close" onClick={onClose}><X className="h-4 w-4" /></button>
    </section>
  );
}
