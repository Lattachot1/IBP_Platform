import type { ReactNode } from 'react';

import { formatRounded, formatShortDay, plural } from '@/lib/format';

import type { OptimizeResult, PlannedOrder } from '../types';
import { niceTop, ordersByDueDay, overdueByDay } from './timeline';

type Show = (event: { clientX: number; clientY: number }, content: ReactNode) => void;

interface DemandLaneProps {
  result: OptimizeResult;
  dayW: number;
  /** count only the orders of one group */
  only?: (order: PlannedOrder) => boolean;
  names: Record<string, string>;
  onHover: Show;
  onLeave: () => void;
}

const ORDERS_H = 46;
const OVERDUE_H = 74;
const LISTED = 5;

/** Tons due per day, the late ones in red. */
export function OrdersLane({ result, dayW, only, names, onHover, onLeave }: DemandLaneProps) {
  const days = ordersByDueDay(result, only);
  const top = niceTop(Math.max(...days.map((d) => d.onTime + d.late)));
  const height = (tons: number) => (tons > 0 ? Math.max(1.5, (tons / top) * (ORDERS_H - 4)) : 0);
  return (
    <svg width={days.length * dayW} height={ORDERS_H} className="block" role="img" aria-label="Tons of orders due on each day">
      {days.map((day, i) => {
        if (!day.orders.length) return null;
        const late = height(day.late);
        const onTime = height(day.onTime);
        const gap = late && onTime ? 1 : 0;
        const x = i * dayW + Math.max(1, dayW * 0.14);
        const width = Math.max(3, dayW * 0.72);
        return (
          <g
            key={i}
            onPointerMove={(event) => onHover(event, (
              <>
                <div className="font-semibold text-slate-900">{formatShortDay(result.days[i].iso)}: {plural(day.orders.length, 'order')} due, {formatRounded(day.onTime + day.late)} t</div>
                {day.late > 0 && <div className="text-rose-700">{formatRounded(day.late)} t will be late</div>}
                {[...day.orders].sort((a, b) => b.open_tons - a.open_tons).slice(0, LISTED).map((o) => (
                  <div key={`${o.order_no}/${o.item_no}`}>
                    {names[o.material_no] ?? o.material_no}, {formatRounded(o.open_tons)} t: {o.status === 'on_time' ? 'on time' : o.ready_date ? `${o.late_days} d late` : 'not covered'}
                  </div>
                ))}
                {day.orders.length > LISTED && <div className="text-slate-500">and {day.orders.length - LISTED} more</div>}
              </>
            ))}
            onPointerLeave={onLeave}
          >
            <rect x={i * dayW} y={0} width={dayW} height={ORDERS_H} fill="transparent" />
            <rect x={x} y={ORDERS_H - late} width={width} height={late} fill="#dc2626" />
            <rect x={x} y={ORDERS_H - late - gap - onTime} width={width} height={onTime} fill="#94a3b8" />
          </g>
        );
      })}
      <line x1={0} x2={days.length * dayW} y1={ORDERS_H - 0.5} y2={ORDERS_H - 0.5} stroke="#cbd5e1" />
    </svg>
  );
}

function steps(values: number[], dayW: number, y: (tons: number) => number): string {
  return values.map((tons, i) => `${i ? 'L' : 'M'}${(i * dayW).toFixed(1)} ${y(tons).toFixed(1)}L${((i + 1) * dayW).toFixed(1)} ${y(tons).toFixed(1)}`).join('');
}

/** Tons overdue on each day, against the plan before the edits. The area is the lateness of the plan. */
export function OverdueLane({ result, before, dayW, only, onHover, onLeave }: Omit<DemandLaneProps, 'names'> & { before: OptimizeResult | null }) {
  const now = overdueByDay(result, only);
  const then = before ? overdueByDay(before, only) : null;
  const top = niceTop(Math.max(...now, ...(then ?? [0])));
  const y = (tons: number) => OVERDUE_H - (tons / top) * (OVERDUE_H - 6);
  const width = now.length * dayW;
  const line = steps(now, dayW, y);
  return (
    <svg
      width={width}
      height={OVERDUE_H}
      className="block"
      role="img"
      aria-label="Tons of orders overdue on each day"
      onPointerMove={(event) => {
        const day = Math.floor((event.clientX - event.currentTarget.getBoundingClientRect().left) / dayW);
        if (day < 0 || day >= now.length) return onLeave();
        onHover(event, (
          <>
            <div className="font-semibold text-slate-900">{formatShortDay(result.days[day].iso)}: {formatRounded(now[day])} t overdue</div>
            {then && <div>{formatRounded(then[day])} t before the changes</div>}
          </>
        ));
      }}
      onPointerLeave={onLeave}
    >
      <line x1={0} x2={width} y1={y(top)} y2={y(top)} stroke="#e2e8f0" />
      <line x1={0} x2={width} y1={y(top / 2)} y2={y(top / 2)} stroke="#e2e8f0" />
      <path d={`${line}L${width} ${OVERDUE_H}L0 ${OVERDUE_H}Z`} fill="#dc2626" fillOpacity={0.12} />
      <path d={line} fill="none" stroke="#dc2626" strokeWidth={1.75} />
      {then && <path d={steps(then, dayW, y)} fill="none" stroke="#334155" strokeWidth={1.5} strokeDasharray="4 3" />}
      <line x1={0} x2={width} y1={OVERDUE_H - 0.5} y2={OVERDUE_H - 0.5} stroke="#cbd5e1" />
    </svg>
  );
}

/** The top of each lane's scale, for the row names. */
export const ordersTop = (result: OptimizeResult, only?: (order: PlannedOrder) => boolean) =>
  niceTop(Math.max(...ordersByDueDay(result, only).map((d) => d.onTime + d.late)));
export const overdueTop = (result: OptimizeResult, before: OptimizeResult | null, only?: (order: PlannedOrder) => boolean) =>
  niceTop(Math.max(...overdueByDay(result, only), ...(before ? overdueByDay(before, only) : [0])));
