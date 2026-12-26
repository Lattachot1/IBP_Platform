import { Scissors, Sprout, Trophy } from 'lucide-react';

import { useWidth } from '../designs/charts';
import { marksOf, type LabVersion } from './tree';

const NODE_H = 100;
const ROW = 164;
/** a version needs this much room; a narrower screen scrolls sideways */
const NARROWEST = 118;

const STATUS: Record<LabVersion['status'], { label: string; Icon: typeof Sprout | null; className: string }> = {
  grown: { label: 'โตต่อ', Icon: Sprout, className: 'text-emerald-800' },
  cut: { label: 'ตัดทิ้ง', Icon: Scissors, className: 'text-slate-600' },
  final: { label: 'เวอร์ชันสมบูรณ์', Icon: Trophy, className: 'text-ube-700' },
  testing: { label: 'กำลังทดลอง', Icon: null, className: 'text-amber-800' },
};

export function StatusMark({ status }: { status: LabVersion['status'] }) {
  const { label, Icon, className } = STATUS[status];
  return <span className={`inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium ${className}`}>{Icon && <Icon className="h-3.5 w-3.5" aria-hidden="true" />}{label}</span>;
}

/** A root that gets thinner on its way from one version to the next. */
function rootPath(x0: number, y0: number, x1: number, y1: number, from: number, to: number): string {
  const bend = y0 + (y1 - y0) * 0.55;
  return `M${x0 - from} ${y0} C${x0 - from} ${bend} ${x1 - to} ${y0 + (y1 - y0) * 0.4} ${x1 - to} ${y1} L${x1 + to} ${y1} C${x1 + to} ${y0 + (y1 - y0) * 0.4} ${x0 + from} ${bend} ${x0 + from} ${y0}Z`;
}

/** The versions as a root system: the first ones at the top, branches below, cut ones pale. */
export function LabTree({ versions, selected, onSelect }: { versions: LabVersion[]; selected: string; onSelect: (id: string) => void }) {
  const [box, room] = useWidth<HTMLDivElement>();
  const rounds = Math.max(...versions.map((v) => v.round));
  const most = Math.max(...Array.from({ length: rounds }, (_, r) => versions.filter((v) => v.round === r + 1).length));
  const width = Math.max(room, most * NARROWEST);
  const nodeW = Math.min(196, width / most - 10);
  const x = (v: LabVersion) => nodeW / 2 + v.lane * (width - nodeW);
  const y = (v: LabVersion) => (v.round - 1) * ROW;
  const alive = (v: LabVersion): boolean => v.status !== 'cut';
  const byId = new Map(versions.map((v) => [v.id, v]));
  const links = versions.flatMap((child) => child.parents.map((id) => ({ parent: byId.get(id)!, child })));
  /** the pale roots first, the living ones on top */
  links.sort((a, b) => Number(alive(a.child)) - Number(alive(b.child)));

  return (
    <div ref={box} className="-m-1 overflow-x-auto overflow-y-hidden p-1">
      <div className="relative" style={{ width, height: (rounds - 1) * ROW + NODE_H }}>
      {width > 0 && (
        <>
          <svg className="absolute inset-0 h-full w-full" aria-hidden="true">
            {links.map(({ parent, child }) => (
              <path key={`${parent.id}-${child.id}`} d={rootPath(x(parent), y(parent) + NODE_H - 2, x(child), y(child) + 2, alive(child) ? 6 : 4, alive(child) ? 3 : 1.5)} fill={alive(child) ? '#475569' : '#cbd5e1'} />
            ))}
          </svg>
          {versions.map((v) => {
            const marks = marksOf(v);
            const on = v.id === selected;
            return (
              <button
                key={v.id}
                type="button"
                aria-pressed={on}
                onClick={() => onSelect(v.id)}
                className={`absolute flex flex-col justify-between rounded-2xl border bg-white px-3 py-2.5 text-left transition-shadow focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ube-600 ${
                  v.status === 'final' ? 'border-ube-600' : v.status === 'cut' ? 'border-dashed border-slate-300' : 'border-slate-300'} ${on ? 'shadow-[0_0_0_2px_#0f172a]' : 'hover:shadow-[0_6px_18px_rgba(15,23,42,0.14)]'}`}
                style={{ left: x(v) - nodeW / 2, top: y(v), width: nodeW, height: NODE_H }}
              >
                <span className="min-w-0">
                  <span className="flex items-baseline gap-1.5"><span className="text-xs font-semibold tabular-nums text-slate-500">{v.id}</span><span className={`truncate text-[13px] font-semibold ${v.status === 'cut' ? 'text-slate-600' : 'text-slate-900'}`}>{v.name}</span></span>
                  <StatusMark status={v.status} />
                </span>
                {marks ? (
                  <span className="flex justify-between gap-1 whitespace-nowrap text-[11px] leading-4 text-slate-600">
                    <span>ตอบถูก<span className="block text-[13px] font-semibold tabular-nums text-slate-900">{Math.round(marks.right * 100)}%</span></span>
                    <span>ใช้ง่าย<span className="block text-[13px] font-semibold tabular-nums text-slate-900">{marks.easy.toFixed(1)}</span></span>
                    {nodeW >= 150 && <span>สวย<span className="block text-[13px] font-semibold tabular-nums text-slate-900">{marks.beauty.toFixed(1)}</span></span>}
                  </span>
                ) : <span className="text-[11px] leading-4 text-slate-600">ยังไม่มีผลทดลอง</span>}
              </button>
            );
          })}
        </>
      )}
      </div>
    </div>
  );
}
