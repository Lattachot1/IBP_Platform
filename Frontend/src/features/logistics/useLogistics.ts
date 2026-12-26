import { useMemo } from 'react';

import { useWantedPlan, type ScenarioSession } from '@/features/scenarios/ScenarioSession';
import { addDays, daysBetween } from '@/lib/dates';

import { arrivalChange, cargoShips, countriesBySea, impactByDestination, planDeliveries, shipmentsOf } from './deliveries';
import { voyageDays } from './places';
import { mainPort, portNamed } from './ports';
import { countryName, useLanes } from './useLanes';

/** The deliveries of the current plan, and what the scenario on screen makes of them. */
export function useLogistics(session: ScenarioSession) {
  const { base, kept, fresh, scenario, supply, assumptions } = session;
  const { lanes, describe, error, reload } = useLanes();
  const [wanted, setVersion] = useWantedPlan(session);
  const version: 'kept' | 'fresh' = wanted === 'fresh' && fresh ? 'fresh' : 'kept';
  const result = version === 'fresh' ? fresh!.result : kept?.result;

  const before = useMemo(() => (base && lanes ? planDeliveries(base.result, lanes, countryName) : null), [base, lanes]);
  const after = useMemo(() => (result && lanes ? planDeliveries(result, lanes, countryName, scenario.voyage) : null), [result, lanes, scenario.voyage]);
  const shipments = useMemo(() => shipmentsOf(after ?? []), [after]);
  const impact = useMemo(() => (before && after ? impactByDestination(before, after) : []), [before, after]);
  const change = useMemo(() => (before && after ? arrivalChange(before, after) : null), [before, after]);

  const home = useMemo(() => {
    const port = mainPort(lanes?.home ?? 'TH')!;
    return { name: port.name, lat: port.lat, lon: port.lon };
  }, [lanes]);
  const origin = portNamed(assumptions.origin) ?? portNamed('Ulsan')!;
  const cargoes = useMemo(() => cargoShips(supply?.cargoes ?? [], scenario.cargo, voyageDays(origin, home)), [supply, scenario.cargo, origin, home]);

  const countries = useMemo(() => countriesBySea(before ?? [], countryName), [before]);

  /** from the first day of the plan until everything has arrived */
  const days = useMemo(() => {
    const first = base?.result.start_date;
    if (!first) return [];
    const last = [...(before ?? []), ...(after ?? [])].reduce((latest, d) => (d.arrives && d.arrives > latest ? d.arrives : latest), addDays(first, base.result.horizon_days - 1));
    return Array.from({ length: daysBetween(first, last) + 1 }, (_, i) => addDays(first, i));
  }, [base, before, after]);

  return { lanes, error, reload, describe, before, after, shipments, impact, change, home, origin, cargoes, countries, days, version, setVersion };
}

export type Logistics = ReturnType<typeof useLogistics>;
