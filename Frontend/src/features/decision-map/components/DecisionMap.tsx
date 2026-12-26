import { Fragment, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

import { carries, LINKS, type Link, type Part, type PartId } from '../map';
import { PartCard } from './PartCard';

/** From this width on the parts stand beside each other with lines between them, below it in a list. */
const WIDE = 880;
const CARD = 122;
const GAP = { x: 40, y: 32 };
/** room under the last row for the line that passes below it */
const BELOW = 30;

/** column and row of each part */
const CELL: Record<PartId, [number, number]> = {
  demand: [0, 0], reactors: [1, 0], stock: [2, 0],
  supply: [0, 1], production: [1, 1], qc: [2, 1], orders: [3, 1], arrival: [4, 1],
  price: [0, 2], selling: [1, 2], margin: [4, 2],
};
const LIST: { title: string; parts: PartId[] }[] = [
  { title: 'What the plan starts from', parts: ['demand', 'supply', 'stock', 'reactors', 'price'] },
  { title: 'What happens in the plant', parts: ['production', 'qc'] },
  { title: 'What comes out', parts: ['orders', 'arrival', 'selling', 'margin'] },
];

type End = ['left' | 'right' | 'top' | 'bottom', number];
/** Where a line leaves and enters, as a share of that side. */
const ROUTE: Record<string, [End, End]> = {
  'demand>production': [['right', 0.5], ['left', 0.24]],
  'reactors>production': [['bottom', 0.5], ['top', 0.5]],
  'stock>production': [['bottom', 0.08], ['right', 0.24]],
  'stock>orders': [['right', 0.5], ['top', 0.5]],
  'production>margin': [['bottom', 0.7], ['left', 0.28]],
  'price>margin': [['bottom', 0.5], ['bottom', 0.5]],
};
const STRAIGHT: [End, End] = [['right', 0.5], ['left', 0.5]];
const OUT = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] } as const;

function pathOf(link: Link, column: number): string {
  const [from, to] = ROUTE[`${link.from}>${link.to}`] ?? STRAIGHT;
  const at = (part: PartId, [side, share]: End) => {
    const x = CELL[part][0] * (column + GAP.x);
    const y = CELL[part][1] * (CARD + GAP.y);
    if (side === 'left' || side === 'right') return [side === 'left' ? x : x + column, y + share * CARD];
    return [x + share * column, side === 'top' ? y : y + CARD];
  };
  const [x0, y0] = at(link.from, from);
  const [bx, by] = at(link.to, to);
  const [x1, y1] = [bx + OUT[to[0]][0] * 5, by + OUT[to[0]][1] * 5];                 // room for the tip of the arrow
  const under = from[0] === 'bottom' && to[0] === 'bottom';
  const reach = (side: End[0]) => (under ? BELOW * 1.2 : side === 'left' || side === 'right' ? Math.max(26, Math.abs(x1 - x0) / 2) : Math.max(20, Math.abs(y1 - y0) * 0.6));
  const bend = (x: number, y: number, side: End[0]) => `${x + OUT[side][0] * reach(side)} ${y + OUT[side][1] * reach(side)}`;
  return `M ${x0} ${y0} C ${bend(x0, y0, from[0])}, ${bend(x1, y1, to[0])}, ${x1} ${y1}`;
}

const IDLE = '#cbd5e1';
const NEAR = '#475569';

/** The parts of the plan and what they hand on. A line that carries the change of the scenario has its color. */
export function DecisionMap({ parts, set, selected, onSelect, color, children }: {
  parts: Record<PartId, Part>;
  /** the parts the scenario changes itself */
  set: Set<PartId>;
  selected: PartId;
  onSelect: (part: PartId) => void;
  /** of the plan on show */
  color: string;
  /** the details of the selected part: under the map, or in the list below that part */
  children: ReactNode;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1000);
  useLayoutEffect(() => {
    const box = host.current!;
    const measure = () => setWidth(box.clientWidth || 1000);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  const card = (id: PartId, className?: string) => (
    <PartCard part={parts[id]} isSet={set.has(id)} selected={selected === id} onSelect={() => onSelect(id)} className={className} />
  );

  if (width < WIDE) {
    return (
      <div ref={host} className="space-y-5">
        {LIST.map((group) => (
          <section key={group.title} aria-label={group.title}>
            <h2 className="mb-2 text-[13px] font-medium text-slate-600">{group.title}</h2>
            <div className="grid grid-flow-dense gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,230px),1fr))]">
              {group.parts.map((id) => (
                <Fragment key={id}>
                  {card(id)}
                  {selected === id && <div className="col-span-full">{children}</div>}
                </Fragment>
              ))}
            </div>
          </section>
        ))}
      </div>
    );
  }

  const column = (width - 4 * GAP.x) / 5;
  const height = 3 * CARD + 2 * GAP.y;
  const lines = LINKS.map((link) => {
    const carrying = carries(link, parts);
    const near = link.from === selected || link.to === selected;
    return { link, carrying, near, stroke: carrying ? color : near ? NEAR : IDLE, order: carrying ? 2 : near ? 1 : 0 };
  }).sort((a, b) => a.order - b.order);
  return (
    <div ref={host} className="space-y-4">
      <div className="relative" style={{ height: height + BELOW }}>
        <svg width={width} height={height + BELOW} className="absolute inset-0" aria-hidden="true">
          <defs>
            {[IDLE, NEAR, color].map((fill) => (
              <marker key={fill} id={`tip-${fill.slice(1)}`} viewBox="0 0 8 8" refX="4" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto">
                <path d="M 0 0 L 8 4 L 0 8 z" fill={fill} />
              </marker>
            ))}
          </defs>
          {lines.map(({ link, carrying, near, stroke }) => (
            <path
              key={`${link.from}>${link.to}`} d={pathOf(link, column)} fill="none" stroke={stroke} strokeWidth={carrying || near ? 2 : 1.5}
              className={carrying ? 'travels' : undefined} markerEnd={`url(#tip-${stroke.slice(1)})`}
            />
          ))}
        </svg>
        {(Object.keys(CELL) as PartId[]).map((id) => (
          <div key={id} className="absolute grid" style={{ left: CELL[id][0] * (column + GAP.x), top: CELL[id][1] * (CARD + GAP.y), width: column, height: CARD }}>{card(id)}</div>
        ))}
        <div className="absolute space-y-1.5 text-xs leading-5 text-slate-600" style={{ left: 3 * (column + GAP.x), top: 0, right: 0 }}>
          {set.size > 0 && <p className="flex items-center gap-2"><span className="flex w-6 justify-center"><i className="h-2 w-2 rounded-full bg-ube-600" aria-hidden="true" /></span>You changed this part</p>}
          {lines.some((line) => line.carrying)
            ? <p className="flex items-center gap-2"><i className="w-6 border-t-2 border-dashed" style={{ borderColor: color }} aria-hidden="true" />The change travels along this line</p>
            : <p className="flex items-center gap-2"><i className="w-6 border-t-2 border-slate-300" aria-hidden="true" />An arrow leads to the part that needs the other one</p>}
        </div>
      </div>
      {children}
    </div>
  );
}
