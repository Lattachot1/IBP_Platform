import { ArrowLeft, ArrowRight, Minus, Plus, Trash2 } from 'lucide-react';

import { formatShortDay } from '@/lib/format';

import { dispOf, gradeColor } from '../grades';
import {
  CLEAN_DAYS, PAIRS, addCleaning, campaignAt, campaignStarts, moveCampaign, normalize, removeCampaign, removeCleaning, resizeCampaign,
  setCampaignGrade, setCampaignPair, splitCampaign, type Draft,
} from '../manualPlan';
import type { PlanSession } from '../PlanSession';

/** Exact changes to the selected campaign, for everything that is awkward to drag. */
export function CampaignInspector({ session, selected, onSelect }: {
  session: PlanSession;
  selected: number | null;
  onSelect: (campaign: number | null) => void;
}) {
  const { plan, grades, rules, editor } = session;
  const draft = plan!.draft;
  const campaign = selected === null ? undefined : draft.campaigns[selected];
  const starts = campaignStarts(draft);

  if (selected === null || !campaign) {
    return (
      <div className="flex min-h-12 items-center border-b border-slate-100 px-4 py-2 text-sm text-slate-600 print:hidden">
        Drag a campaign to move it, or its edge to change its length. Click one to change its grade or add a campaign after it.
      </div>
    );
  }

  const last = selected === draft.campaigns.length - 1;
  const before = draft.campaigns[selected - 1]?.grade;
  const after = draft.campaigns[selected + 1]?.grade;
  const allowed = (from: string | undefined, to: string | undefined) =>
    !from || !to || from === to || !rules || rules.transitions.some(([a, b]) => a === from && b === to);
  const fits = grades.filter((g) => allowed(before, g.id) && allowed(g.id, after));
  const others = grades.filter((g) => !fits.includes(g));
  const canFollow = grades.filter((g) => g.id !== campaign.grade && allowed(campaign.grade, g.id));

  /** Apply a change and stay on the campaign that covers `day`. */
  function change(next: Draft, day: number) {
    const done = normalize(next);
    onSelect(campaignAt(done, day));
    editor.commit(done);
  }
  const start = starts[selected];
  const dayName = (day: number) => formatShortDay(plan!.result.days[Math.min(day, plan!.result.days.length - 1)].iso);
  const small = 'icon-btn h-8 w-8';

  return (
    <div className="flex min-h-12 flex-wrap items-center gap-x-4 gap-y-2 border-b border-slate-100 px-4 py-2 text-sm print:hidden">
      <label className="inline-flex items-center gap-2">
        <span className="h-3 w-3 rounded-[3px]" style={{ background: gradeColor(campaign.grade) }} aria-hidden="true" />
        <span className="sr-only">Grade</span>
        <select className="field py-1 font-medium" value={campaign.grade} onChange={(e) => change(setCampaignGrade(draft, selected, e.target.value), start)}>
          <optgroup label="Allowed here">
            {fits.map((g) => <option key={g.id} value={g.id}>{g.disp}</option>)}
          </optgroup>
          {others.length > 0 && (
            <optgroup label="Breaks a grade-change rule here">
              {others.map((g) => <option key={g.id} value={g.id}>{g.disp}</option>)}
            </optgroup>
          )}
        </select>
      </label>
      <span className="text-slate-600">{dayName(start)} to {dayName(start + campaign.days - 1)}</span>
      <div className="inline-flex items-center gap-1" role="group" aria-label="Length">
        <button type="button" className={small} disabled={last || campaign.days < 2} aria-label="One day shorter" onClick={() => change(resizeCampaign(draft, selected, campaign.days - 1), start)}><Minus className="h-3.5 w-3.5" /></button>
        <span className="min-w-14 text-center font-medium tabular-nums">{campaign.days} {campaign.days === 1 ? 'day' : 'days'}</span>
        <button type="button" className={small} disabled={last || draft.campaigns[selected + 1].days < 2} aria-label="One day longer" onClick={() => change(resizeCampaign(draft, selected, campaign.days + 1), start)}><Plus className="h-3.5 w-3.5" /></button>
        {rules && campaign.days < rules.min_run_days[campaign.grade] && !last && (
          <span className="text-xs font-medium text-rose-700">shortest run is {rules.min_run_days[campaign.grade]} days</span>
        )}
      </div>
      <div className="inline-flex items-center gap-1" role="group" aria-label="Position">
        <button type="button" className={small} disabled={selected === 0} aria-label="Move earlier" title="Move earlier (Shift + left arrow)" onClick={() => {
          const moved = moveCampaign(draft, selected, selected - 1);
          change(moved, campaignStarts(moved)[selected - 1]);
        }}><ArrowLeft className="h-3.5 w-3.5" /></button>
        <button type="button" className={small} disabled={last} aria-label="Move later" title="Move later (Shift + right arrow)" onClick={() => {
          const moved = moveCampaign(draft, selected, selected + 1);
          change(moved, campaignStarts(moved)[selected + 1]);
        }}><ArrowRight className="h-3.5 w-3.5" /></button>
      </div>
      <label className="inline-flex items-center gap-2">
        <span className="sr-only">Add a campaign at its end</span>
        <select
          className="field py-1"
          value=""
          disabled={campaign.days < 2}
          title={campaign.days < 2 ? 'This campaign has only one day' : 'The new campaign takes the last days of this one'}
          onChange={(e) => {
            const days = Math.min(campaign.days - 1, rules?.min_run_days[e.target.value] ?? 2);
            change(splitCampaign(draft, selected, e.target.value, days), start + campaign.days - 1);
          }}
        >
          <option value="" disabled>Add a campaign at its end</option>
          {canFollow.map((g) => <option key={g.id} value={g.id}>{dispOf(g.id, grades)}</option>)}
        </select>
      </label>
      {!editor.arrange && (
        <div className="inline-flex flex-wrap items-center gap-2">
          {!rules?.vcr_grades.includes(campaign.grade) && PAIRS.map((pair) => (
            <button key={pair} type="button" className="btn btn-sm" onClick={() => change(setCampaignPair(draft, selected, pair), start)}>Run on {pair}</button>
          ))}
          {PAIRS.map((pair) => (
            <button key={pair} type="button" className="btn btn-sm" onClick={() => change(addCleaning(draft, pair, start), start)}>Clean {pair} from {dayName(start)}</button>
          ))}
          {draft.cleanings.map((c, i) => (c.start < start + campaign.days && c.start + CLEAN_DAYS > start ? (
            <button key={`${c.pair}-${c.start}`} type="button" className="btn btn-sm" onClick={() => change(removeCleaning(draft, i), start)}>Remove the {c.pair} cleaning of {dayName(c.start)}</button>
          ) : null))}
        </div>
      )}
      <button type="button" className="icon-btn ml-auto h-8 gap-1.5 px-2.5 text-xs font-medium" disabled={draft.campaigns.length < 2} onClick={() => change(removeCampaign(draft, selected), Math.max(0, start - 1))}>
        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />Remove
      </button>
    </div>
  );
}
