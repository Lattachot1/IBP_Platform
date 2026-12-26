/** GET /api/v1/order-coverage and /api/v1/forecast-grid. */

import { getJson } from '@/lib/apiClient';

export interface Coverage {
  orders: number;
  open_tons: number;
  stock_tons: number;
  qc_tons: number;
  /** open tons that stock and lots in QC can serve */
  covered_tons: number;
  to_produce_tons: number;
  orders_to_produce: number;
  /** orders due before anything made now could leave QC */
  late_orders: number;
  late_tons: number;
  /** due date of the first order that needs new output, and its last production day */
  first_due: string | null;
  produce_by: string | null;
}

export interface ProductCoverage extends Coverage {
  material_no: string;
  description: string;
  group: string;
}

export interface OrderCoverage {
  snapshot_date: string | null;
  start_date: string;
  qc_days: number;
  totals: Coverage;
  groups: (Coverage & { group: string })[];
  /** products with open orders, the most urgent first */
  products: ProductCoverage[];
  warnings: string[];
}

export interface ForecastCell {
  group_code: string;
  month: string;
  /** effective forecast (manual overrides engine), null when there is none */
  tons: number | null;
  ordered_tons: number;
}

export const getOrderCoverage = () => getJson<OrderCoverage>('/api/v1/order-coverage');

export const getForecastGrid = (firstMonth: string, months: number) =>
  getJson<ForecastCell[]>(`/api/v1/forecast-grid?start_month=${firstMonth}&months=${months}`);
