import { monthOf, monthsBetween, todayIso } from '@/lib/dates';
import { clamp } from '@/lib/format';

export const HORIZON_MAX = 12;       // GET /api/v1/forecast takes no more

/** Months from the last billed one to this month: the billing file ends some months ago. */
const passed = (trainedThrough: string, today: string) => monthsBetween(trainedThrough, monthOf(today));

/** Months to forecast so that the chart reaches three months past today. */
export const defaultHorizon = (trainedThrough: string, today = todayIso()) => clamp(passed(trainedThrough, today) + 3, 3, HORIZON_MAX);

/** The shortest forecast that still holds this month. */
export const leastHorizon = (trainedThrough: string, today = todayIso()) => clamp(passed(trainedThrough, today), 1, HORIZON_MAX - 1);
