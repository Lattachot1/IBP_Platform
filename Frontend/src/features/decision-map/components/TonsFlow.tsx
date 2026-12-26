import { useLayoutEffect, useMemo, useRef, useState } from 'react';

import { HoverCard, useHover } from '@/components/ui/HoverCard';
import { GroupName } from '@/components/ui/GroupName';
import { gradeColor } from '@/features/optimize/grades';
import type { OptimizeResult } from '@/features/optimize/types';
import { formatRounded } from '@/lib/format';

import { flowOf, SOURCES, TARGETS, tonsByGroup, totalOf, type Band, type Box } from '../tons';

const HEIGHT = 340;
const GAP = 16;
const NODE = 8;
/** room for the names beside the outer columns */
const LEFT = 112;
const RIGHT = 124;
const NARROWEST = 500;
const INK = '#334155';

const tons = (n: number) => `${formatRounded(n)} t`;
const NAMES: Record<string, string> = Object.fromEntries([...SOURCES, ...TARGETS].map(({ id, label }) => [id, label]));

function ribbon({ y0, y1, height }: Band, x0: number, x1: number): string {
  const mid = (x0 + x1) / 2;
  return `M ${x0} ${y0} C ${mid} ${y0}, ${mid} ${y1}, ${x1} ${y1} V ${y1 + height} C ${mid} ${y1 + height}, ${mid} ${y0 + height}, ${x0} ${y0 + height} Z`;
}

/** Rubber from stock and production, through the products, to the orders and the demand it is for. */
export function TonsFlow({ result, nameOf }: { result: OptimizeResult; nameOf: (group: string) => string }) {
  const rows = useMemo(() => tonsByGroup(result), [result]);
  const flow = useMemo(() => flowOf(rows, HEIGHT, GAP), [rows]);
  const all = totalOf(rows);
  const [focus, setFocus] = useState<string | null>(null);
  const [asTable, setAsTable] = useState(false);
  const { hover, show, hide } = useHover();
  const host = useRef<HTMLDivElement>(null);
  const [measured, setMeasured] = useState(700);
  useLayoutEffect(() => {
    if (!host.current) return undefined;
    const box = host.current;
    const measure = () => setMeasured(box.clientWidth || 700);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [asTable]);
  if (!rows.length) return null;

  const width = Math.max(NARROWEST, measured);
  const middle = LEFT + (width - LEFT - RIGHT - NODE) / 2;
  const x = [LEFT - NODE, middle, width - RIGHT];
  const inFocus = (band: Band) => !focus || band.from === focus || band.to === focus || band.group === focus;
  const leave = () => {
    setFocus(null);
    hide();
  };
  const details = (box: Box) => {
    const parts = flow.bands.filter((band) => band.from === box.id || band.to === box.id);
    return (
      <>
        <span className="block font-semibold text-slate-900">{NAMES[box.id] ?? nameOf(box.id)}, {tons(box.tons)}</span>
        {parts.map((band) => (
          <span key={band.id} className="flex justify-between gap-5"><span>{band.from === box.id ? NAMES[band.to] ?? nameOf(band.to) : NAMES[band.from] ?? nameOf(band.from)}</span><span className="tabular-nums">{tons(band.tons)}</span></span>
        ))}
      </>
    );
  };

  return (
    <section className="card px-5 py-4" aria-label="Where the tons go">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h2 className="panel-title">Where the tons go</h2>
          <p className="panel-note">{tons(all.tons)} of rubber: what is there, what is made, and what it is for.</p>
        </div>
        <button type="button" className="btn btn-sm" aria-pressed={asTable} onClick={() => setAsTable(!asTable)}>{asTable ? 'Show as a chart' : 'Show as a table'}</button>
      </div>
      {asTable ? (
        <div className="table-scroll -mx-5 mt-4">
          <table className="data-table min-w-[540px] !text-[13px]">
            <thead>
              <tr><th scope="col">Tons</th>{[...SOURCES, ...TARGETS].map(({ id, label }) => <th key={id} scope="col" className="num !px-2 last:!pr-5">{label}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.group}>
                  <td className="whitespace-nowrap"><GroupName group={row.group}>{nameOf(row.group)}</GroupName></td>
                  {SOURCES.map(({ id }) => <td key={id} className="num !px-2 last:!pr-5">{formatRounded(row.from[id])}</td>)}
                  {TARGETS.map(({ id }) => <td key={id} className="num !px-2 last:!pr-5">{formatRounded(row.to[id])}</td>)}
                </tr>
              ))}
              <tr className="font-semibold text-slate-900">
                <td>Together</td>
                {SOURCES.map(({ id }) => <td key={id} className="num !px-2 last:!pr-5">{formatRounded(all.from[id])}</td>)}
                {TARGETS.map(({ id }) => <td key={id} className="num !px-2 last:!pr-5">{formatRounded(all.to[id])}</td>)}
              </tr>
            </tbody>
          </table>
        </div>
      ) : (
        <div ref={host} className="table-scroll mt-4">
          <svg width={width} height={HEIGHT + 4} role="img" aria-label={`Flow of ${tons(all.tons)}. The same figures are in the table.`} onPointerLeave={leave}>
            <g transform="translate(0 2)">
              {flow.bands.map((band) => {
                const first = band.to === band.group;
                return (
                  <path
                    key={band.id} d={ribbon(band, first ? x[0] + NODE : x[1] + NODE, first ? x[1] : x[2])} style={{ fill: gradeColor(band.group) }}
                    opacity={inFocus(band) ? (focus ? 0.6 : 0.42) : 0.1} className="transition-opacity"
                    onPointerMove={(event) => {
                      setFocus(band.group);
                      show(event, `${NAMES[band.from] ?? nameOf(band.from)} to ${NAMES[band.to] ?? nameOf(band.to)}: ${tons(band.tons)}`);
                    }}
                  />
                );
              })}
              {flow.columns.map((boxes, column) => boxes.map((box) => (
                <g
                  key={box.id}
                  onPointerMove={(event) => {
                    setFocus(box.id);
                    show(event, details(box));
                  }}
                >
                  <rect x={x[column]} y={box.y} width={NODE} height={Math.max(1.5, box.height)} rx={1.5} style={{ fill: column === 1 ? gradeColor(box.id) : INK }} />
                  <text
                    x={column === 0 ? x[0] - 8 : x[column] + NODE + 8} y={box.y + box.height / 2} textAnchor={column === 0 ? 'end' : 'start'}
                    className="text-[12px]" stroke={column === 1 ? '#fff' : undefined} strokeWidth={column === 1 ? 3 : undefined} paintOrder="stroke" fill="#0f172a"
                  >
                    {column === 1 ? (
                      <tspan dy="0.35em"><tspan fontWeight={600}>{nameOf(box.id)}</tspan> {formatRounded(box.tons)} t</tspan>
                    ) : (
                      <>
                        <tspan fontWeight={600} dy="-0.2em">{NAMES[box.id]}</tspan>
                        <tspan x={column === 0 ? x[0] - 8 : x[column] + NODE + 8} dy="1.25em" fill="#475569">{tons(box.tons)}</tspan>
                      </>
                    )}
                  </text>
                </g>
              )))}
            </g>
          </svg>
          <HoverCard hover={hover} />
        </div>
      )}
    </section>
  );
}
