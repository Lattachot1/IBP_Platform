import { useState } from 'react';

import { PORTS } from '@/features/logistics/ports';
import { countryName } from '@/features/logistics/useLanes';
import { formatRounded, plural } from '@/lib/format';

import type { ScenarioSession } from '../ScenarioSession';
import { SUPPLY_DEFAULTS } from '../supply';

const COUNTRIES = Array.from(new Set(PORTS.map((port) => port.country)))
  .map((code) => ({ code, name: countryName(code), ports: PORTS.filter((port) => port.country === code) }))
  .sort((a, b) => a.name.localeCompare(b.name));

/** Says that the butadiene deliveries are an example, and lets them be changed. */
export function SupplyNote({ session, withOrigin = false }: {
  session: ScenarioSession;
  /** also where the cargoes come from */
  withOrigin?: boolean;
}) {
  const { assumptions, assume, supply } = session;
  const [open, setOpen] = useState(false);
  const field = (id: string, label: string, value: number, min: number, max: number, onChange: (value: number) => void) => (
    <div>
      <label htmlFor={id} className="field-label">{label}</label>
      <input
        id={id} type="number" min={min} max={max} className="field w-full" value={value}
        onChange={(e) => onChange(Math.min(max, Math.max(min, Math.round(Number(e.target.value)) || min)))}
      />
    </div>
  );
  return (
    <div className="text-xs leading-5 text-slate-600">
      Example deliveries: the client files hold no tank stock and no cargoes. One comes{withOrigin && ` from ${assumptions.origin}`} every {plural(assumptions.everyDays, 'day')},
      with {plural(assumptions.reserveDays, 'day')} of butadiene left.{' '}
      <button type="button" className="link" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close' : 'Change'}</button>
      {open && (
        <div className="mt-3 space-y-3 rounded-lg bg-slate-50 p-3 text-sm">
          {field('supply-every', 'Days between two cargoes', assumptions.everyDays, 5, 60, (everyDays) => assume({ ...assumptions, everyDays }))}
          {field('supply-reserve', 'Days of butadiene left when one arrives', assumptions.reserveDays, 0, 30, (reserveDays) => assume({ ...assumptions, reserveDays }))}
          {withOrigin && (
            <div>
              <label htmlFor="supply-origin" className="field-label">Port they come from</label>
              <select id="supply-origin" className="field w-full" value={assumptions.origin} onChange={(e) => assume({ ...assumptions, origin: e.target.value })}>
                {COUNTRIES.map(({ code, name, ports }) => (
                  <optgroup key={code} label={name}>{ports.map((port) => <option key={port.name} value={port.name}>{port.name}</option>)}</optgroup>
                ))}
              </select>
            </div>
          )}
          <p className="text-xs leading-5 text-slate-600">
            Each cargo brings what the current plan uses until the next one{supply?.cargoes.length ? `, here ${supply.cargoes.map((c) => formatRounded(c.tons)).join(', ')} t` : ''}.
          </p>
          <button type="button" className="btn btn-sm" onClick={() => assume(SUPPLY_DEFAULTS)}>Back to the example</button>
        </div>
      )}
    </div>
  );
}
