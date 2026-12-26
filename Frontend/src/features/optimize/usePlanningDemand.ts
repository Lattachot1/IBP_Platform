import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';

import { describeFailure, getJson } from '@/lib/apiClient';
import { demandError, demandMonths, type MonthlyDemand, type PlanForm } from './planForm';

interface ProductDemandCell {
  month: string;
  tons: number | null;
  ordered_tons: number;
  group_ordered_tons: number;
  forecast_share: number;
}

interface DemandProduct {
  material_no: string;
  description: string;
  group_code: string;
  is_active: boolean;
  months: ProductDemandCell[];
}

/** The forecast of some months, for the products expected to sell more than is ordered. */
function forecastOf(products: DemandProduct[], months: string[]): MonthlyDemand {
  const demand: MonthlyDemand = {};
  for (const month of months) {
    demand[month] = {};
    for (const product of products) {
      const cell = product.months.find((candidate) => candidate.month === month);
      if (cell && cell.tons !== null && cell.tons > cell.ordered_tons) demand[month][product.material_no] = String(cell.tons);
    }
  }
  return demand;
}

function fetchProducts(first: string, months: number) {
  return getJson<DemandProduct[]>(`/api/v1/product-demand-grid?start_month=${first.slice(0, 7)}&months=${months}`);
}

/** The products with their orders and forecast per month, and the demand typed over them. Loads once `active`. */
export function usePlanningDemand(form: PlanForm, setForm: Dispatch<SetStateAction<PlanForm>>, active = true) {
  const months = demandMonths(form);
  const [first] = months;
  const count = months.length;
  const scope = `${first}/${count}`;
  const latest = useRef(0);
  const [snapshot, setSnapshot] = useState<{ scope: string; products: DemandProduct[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  /** `withForecast`: plan for the forecast as it is now, in place of every amount in the form */
  const load = useCallback(async (withForecast = false) => {
    const seq = ++latest.current;
    setLoading(true);
    setError(null);
    try {
      const products = await fetchProducts(first, count);
      if (seq !== latest.current) return;
      setSnapshot({ scope, products });
      if (withForecast) setForm((previous) => ({ ...previous, monthlyDemand: {}, withForecast: true }));
    } catch (err) {
      if (seq === latest.current) setError(describeFailure(err));
    } finally {
      if (seq === latest.current) setLoading(false);
    }
  }, [first, count, scope, setForm]);

  useEffect(() => {
    if (!active) return;
    void load();
    return () => { latest.current += 1; };
  }, [load, active]);

  // Months without amounts get the forecast: all of them once it is asked for, later those that come into the plan.
  const missing = form.withForecast ? months.filter((month) => !form.monthlyDemand[month]).join() : '';
  useEffect(() => {
    if (!missing || snapshot?.scope !== scope) return;
    const forecast = forecastOf(snapshot.products, missing.split(','));
    setForm((previous) => ({ ...previous, monthlyDemand: { ...previous.monthlyDemand, ...forecast } }));
  }, [missing, snapshot, scope, setForm]);

  const products = snapshot?.scope === scope ? snapshot.products : [];
  const floors: Record<string, Record<string, number>> = {};
  for (const product of products) {
    for (const cell of product.months) (floors[cell.month] ??= {})[product.material_no] = cell.ordered_tons;
  }
  let orderedTons = 0;
  let plannedTons = 0;
  for (const month of months) {
    for (const [material, floor] of Object.entries(floors[month] ?? {})) {
      const raw = form.monthlyDemand[month]?.[material]?.trim();
      orderedTons += floor;
      plannedTons += raw ? Number(raw) || 0 : floor;
    }
  }
  const invalid = months.some((month) => Object.entries(form.monthlyDemand[month] ?? {}).some(
    ([material, raw]) => demandError(raw, floors[month]?.[material] ?? 0) !== null,
  ));

  function update(month: string, material: string, raw: string) {
    setForm((previous) => ({
      ...previous,
      monthlyDemand: {
        ...previous.monthlyDemand,
        [month]: { ...previous.monthlyDemand[month], [material]: raw },
      },
    }));
  }

  /** Back to the actual orders, without forecast or typed demand. */
  function ordersOnly() {
    setForm((previous) => ({ ...previous, monthlyDemand: {}, withForecast: false }));
  }

  return { months, products, floors, orderedTons, plannedTons, loading, error, invalid, forecastMissing: missing !== '', load, update, ordersOnly };
}

export type PlanningDemand = ReturnType<typeof usePlanningDemand>;
