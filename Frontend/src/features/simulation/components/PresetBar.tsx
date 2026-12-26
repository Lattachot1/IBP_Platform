import type { PresetType } from '../useScenarioSimulator';

// Two starting points: demand inside and above the plant's capacity
export function PresetBar({ onApplyPreset }: { onApplyPreset: (preset: PresetType) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Example scenarios">
      <button type="button" onClick={() => onApplyPreset('base')} className="btn">Normal month</button>
      <button type="button" onClick={() => onApplyPreset('surge')} className="btn">Demand +20%</button>
    </div>
  );
}
