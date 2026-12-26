import { useState, type FormEvent } from 'react';

import { Modal } from '@/components/ui/Modal';
import { describeFailure } from '@/lib/apiClient';

/** Name a plan and decide whether every page works from it. */
export function SavePlanDialog({ suggestedName, suggestedNote = '', conflicts = 0, makeCurrent = conflicts === 0, onSave, onClose }: {
  suggestedName: string;
  suggestedNote?: string;
  conflicts?: number;
  /** is "make it the current plan" ticked at first? */
  makeCurrent?: boolean;
  onSave: (name: string, note: string, current: boolean) => Promise<void>;
  onClose: () => void;
}) {
  const [name, setName] = useState(suggestedName);
  const [note, setNote] = useState(suggestedNote);
  const [current, setCurrent] = useState(makeCurrent);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onSave(name.trim(), note.trim(), current);
      onClose();
    } catch (err) {
      setError(describeFailure(err));
      setSaving(false);
    }
  }

  return (
    <Modal title="Save plan" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {conflicts > 0 && (
          <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">
            This plan breaks {conflicts === 1 ? 'a plant rule' : `${conflicts} plant rules`}. You can save it to work on later.
          </p>
        )}
        <div>
          <label htmlFor="plan-name" className="field-label">Name</label>
          <input id="plan-name" className="field w-full" required maxLength={100} autoFocus value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <label htmlFor="plan-note" className="field-label">Note (optional)</label>
          <textarea id="plan-note" className="field w-full" rows={2} maxLength={500} placeholder="What is different, and why" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input type="checkbox" className="mt-1" checked={current} onChange={(e) => setCurrent(e.target.checked)} />
          <span>
            <span className="font-medium text-slate-900">Make it the current plan</span>
            <span className="block text-xs leading-5 text-slate-600">The cockpit, the scenarios and the logistics page then work from it.</span>
          </span>
        </label>
        {error && <p role="alert" className="text-sm text-rose-700">The plan was not saved: {error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={saving || !name.trim()}>{saving ? 'Saving' : 'Save plan'}</button>
        </div>
      </form>
    </Modal>
  );
}
