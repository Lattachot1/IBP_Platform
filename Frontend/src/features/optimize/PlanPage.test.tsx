// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterAll, describe, expect, it, vi } from 'vitest';

import PlanPage from '@/app/optimize/page';
import { base, fakeBackend, openPage, savedPlan } from '@/features/plans/testApp';
import { order, planResult } from '@/features/plans/testPlans';
import { addDays } from '@/lib/dates';

import { VERSIONS } from './lab/tree';
import type { Draft } from './manualPlan';
import type { CheckItem, OptimizeResult } from './types';

// jsdom has no pointer events; a mouse event has everything the Gantt reads
const browser = document.defaultView!;
Object.defineProperty(browser, 'PointerEvent', { value: class extends browser.MouseEvent {} });
vi.setSystemTime('2026-12-24T09:00:00');
afterAll(() => { vi.useRealTimers(); });

/** What the backend says to a schedule: the VCR-412 order waits one day for every day BR150 runs beyond four. */
function judged(draft: unknown, changes: Partial<OptimizeResult> = {}): OptimizeResult {
  const { campaigns } = draft as Draft;
  const wait = campaigns[0].grade === 'BR150' ? campaigns[0].days - 4 : 0;
  const late = wait > 0 ? { late_days: wait, ready_date: addDays('2026-12-20', wait), status: 'late' as const } : {};
  return planResult([order(), order({ order_no: 'SO-2', open_tons: 60 }), order({ order_no: 'SO-3', material_no: '990501', open_tons: 40, ...late })], changes, campaigns);
}
const month = (iso: string, tons: number | null, ordered: number) => ({ month: iso, tons, ordered_tons: ordered, group_ordered_tons: ordered, forecast_share: 1 });
const product = (material_no: string, description: string, group_code: string, december: number, ordered: number) => ({
  material_no, description, group_code, is_active: true, months: [month('2026-12-01', december, ordered), month('2027-01-01', december + 100, 0)],
});

const { sent, answer } = fakeBackend({
  '/api/v1/stock': () => ({ snapshot_date: '2026-12-09' }),
  '/api/v1/product-demand-grid': () => [product('990101', 'BR150 MOCK-A', 'BR150', 300, 160), product('990501', 'VCR-412 MOCK-A', 'VCR412', 40, 40)],
  '/api/v1/optimize/evaluate': (body) => judged(body),
  '/api/v1/optimize': () => judged({ campaigns: [{ grade: 'VCR412', days: 6 }, { grade: 'BR150', days: 16 }] }),
  '/api/v1/plans': (body) => (body ? { ...savedPlan, ...(body as object), plan_id: 8 } : [savedPlan]),
});

const button = (name: string | RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement;
const region = (name: string) => screen.getByRole('region', { name });
const field = (name: string) => screen.getByLabelText(name) as HTMLInputElement;
const bars = () => Array.from(document.querySelectorAll('[data-campaign]')).map((bar) => bar.getAttribute('aria-label'));
const PLAN = ['BR150, 10 Dec to 13 Dec, 4 days', 'VCR-412, 14 Dec to 19 Dec, 6 days'];
const LONGER = ['BR150, 10 Dec to 14 Dec, 5 days', 'VCR-412, 15 Dec to 19 Dec, 5 days'];
const lastSent = (path: string) => sent[path].at(-1)!;
const open = async () => {
  openPage(<PlanPage />);
  await waitFor(() => expect(bars()).toEqual(PLAN));
  // a plan that was just opened has no run selected: let the page say so before a test selects one
  await act(async () => {});
};
const DAY = 101.2;                                                  // px: ten days in the width the Gantt starts with
/** Take a part of the schedule and pull it by some days; the pointer stays down. */
function pull(part: Element, days: number) {
  fireEvent.pointerDown(part, { clientX: 500 });
  fireEvent.pointerMove(document.body, { clientX: 500 + days * DAY });
}
const letGo = (days: number) => fireEvent.pointerUp(document.body, { clientX: 500 + days * DAY });
const edge = () => screen.getByTitle('Drag to make BR150 longer or shorter');

describe('Production plan', () => {
  it('opens with the current plan, its figures and its orders', async () => {
    await open();
    expect(screen.getByText('Current plan')).toBeTruthy();
    expect(region('Figures of the plan').textContent).toContain('Orders on time3of 3');
    expect(button('Save plan').disabled).toBe(true);
    expect(screen.queryByRole('region', { name: 'Impact of your changes' })).toBeNull();
    const orders = region('Sales orders');
    const rows = () => within(orders).getAllByRole('row').slice(1).map((row) => row.textContent);
    expect(rows()).toHaveLength(3);
    fireEvent.change(within(orders).getByRole('searchbox'), { target: { value: 'vcr' } });
    expect(rows()).toEqual([expect.stringContaining('SO-3/10')]);
    fireEvent.change(within(orders).getByRole('searchbox'), { target: { value: 'germany' } });
    await waitFor(() => expect(rows()).toHaveLength(3));
    fireEvent.click(within(orders).getByRole('radio', { name: 'Not on time (0)' }));
    fireEvent.change(within(orders).getByRole('searchbox'), { target: { value: '' } });
    expect(rows()).toEqual(['Every order due in the plan is ready on its loading date']);
  });

  it('shows what an exact change does, and takes it back step by step', async () => {
    await open();
    fireEvent.focus(button(PLAN[0]));
    fireEvent.click(button('One day longer'));
    expect(bars()).toEqual(LONGER);                                 // on screen before the check is back
    const dock = await screen.findByRole('region', { name: 'Impact of your changes' });
    expect(lastSent('/api/v1/optimize/evaluate')).toMatchObject({ campaigns: [{ grade: 'BR150', days: 5 }, { grade: 'VCR412', days: 5 }], arrange_reactors: true });
    expect(dock.textContent).toContain('Orders on time2 -1, worse');
    expect(region('Figures of the plan, compared with before your changes').textContent).toContain('Late orders40t+40 t, worse');
    expect(screen.getByText('Changed, not saved')).toBeTruthy();
    fireEvent.click(within(dock).getByRole('button', { name: '1 order affected' }));
    expect(within(dock).getByRole('row', { name: /SO-3\/10/ }).textContent).toContain('+1 d');

    fireEvent.keyDown(button(LONGER[0]), { key: 'ArrowRight' });
    await waitFor(() => expect(dock.textContent).toContain('Late ton-days80'));
    fireEvent.click(button('Undo'));
    expect(bars()).toEqual(LONGER);
    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
    expect(bars()).toEqual(PLAN);
    expect(screen.queryByRole('region', { name: 'Impact of your changes' })).toBeNull();
    expect(button('Undo').disabled).toBe(true);
    fireEvent.click(button('Redo'));
    expect(bars()).toEqual(LONGER);
    fireEvent.click(button('Discard changes'));
    expect(bars()).toEqual(PLAN);
    expect(screen.getByText('Current plan')).toBeTruthy();
  });

  it('shows the effect while an edge is dragged; Escape leaves everything as it was', async () => {
    await open();
    pull(edge(), 1);
    expect(bars()).toEqual(LONGER);
    await waitFor(() => expect(document.body.textContent).toContain('BR150, 5 days: 10 Dec to 14 DecOrders on time2 -1, worse'));
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(bars()).toEqual(PLAN);
    expect(document.body.textContent).not.toContain('BR150, 5 days');
    letGo(1);                                                       // nothing hangs on the pointer any more
    expect(screen.queryByRole('region', { name: 'Impact of your changes' })).toBeNull();

    pull(edge(), 2);
    letGo(2);
    await waitFor(() => expect(region('Impact of your changes').textContent).toContain('Late ton-days80'));
    expect(button(/^BR150, 10 Dec/).getAttribute('aria-pressed')).toBe('true');
  });

  it('changes the order of two campaigns when one is dragged past the other', async () => {
    await open();
    pull(button(PLAN[0]).firstElementChild!, 4);                    // its middle has not passed the other one's yet
    expect(bars()).toEqual(PLAN);
    fireEvent.pointerMove(document.body, { clientX: 500 + 6 * DAY });
    letGo(6);
    await waitFor(() => expect(lastSent('/api/v1/optimize/evaluate').campaigns).toEqual([{ grade: 'VCR412', days: 6 }, { grade: 'BR150', days: 4 }]));
    expect(bars()).toEqual(['VCR-412, 10 Dec to 15 Dec, 6 days', 'BR150, 16 Dec to 19 Dec, 4 days']);
  });

  it('adds and removes a campaign, and offers only grades that may follow', async () => {
    await open();
    fireEvent.focus(button(PLAN[1]));
    const add = field('Add a campaign at its end');
    expect(within(add).getAllByRole('option').map((option) => option.textContent)).toEqual(['Add a campaign at its end', 'BR150']);
    fireEvent.change(add, { target: { value: 'BR150' } });
    await waitFor(() => expect(lastSent('/api/v1/optimize/evaluate').campaigns).toEqual([{ grade: 'BR150', days: 4 }, { grade: 'VCR412', days: 4 }, { grade: 'BR150', days: 2 }]));
    fireEvent.click(button('Remove'));
    await waitFor(() => expect(lastSent('/api/v1/optimize/evaluate').campaigns).toEqual([{ grade: 'BR150', days: 4 }, { grade: 'VCR412', days: 6 }]));
  });

  it('saves the edited plan, and every page works from it', async () => {
    await open();
    fireEvent.focus(button(PLAN[0]));
    fireEvent.click(button('One day longer'));
    const dock = await screen.findByRole('region', { name: 'Impact of your changes' });
    await waitFor(() => expect(within(dock).getByRole('button', { name: 'Save plan' })).toHaveProperty('disabled', false));
    fireEvent.click(within(dock).getByRole('button', { name: 'Save plan' }));
    fireEvent.change(field('Name'), { target: { value: 'One more day of BR150' } });
    const plan = { ...savedPlan, plan_id: 8, name: 'One more day of BR150', draft: { ...savedPlan.draft, campaigns: [{ grade: 'BR150', days: 5 }, { grade: 'VCR412', days: 5 }] } };
    answer({ '/api/v1/plans/current': () => ({ plan, result: judged(plan.draft), problem: null }) });
    fireEvent.click(within(screen.getByRole('dialog', { hidden: true })).getByRole('button', { name: 'Save plan', hidden: true }));
    await waitFor(() => expect(screen.getByText('One more day of BR150')).toBeTruthy());
    expect(lastSent('/api/v1/plans')).toMatchObject({ name: 'One more day of BR150', current: true, draft: { campaigns: [{ days: 5 }, { days: 5 }] } });
    await waitFor(() => expect(screen.getByText('Current plan')).toBeTruthy());
    expect(bars()).toEqual(LONGER);
    expect(screen.queryByRole('region', { name: 'Impact of your changes' })).toBeNull();
  });

  it('lists the current plan with the figures of today, the others with those of the day they were saved', async () => {
    const kpis = { total_tons: 5000, changeover_days: 1, conflicts: 1, orders_in_horizon: 9, orders_on_time: 2 };
    answer({ '/api/v1/plans': () => [{ ...savedPlan, plan_id: 9, name: 'Old plan', current: false, kpis }, { ...savedPlan, kpis }] });
    await open();
    fireEvent.click(button('Saved plans'));
    const old = (await screen.findByText('Old plan')).closest('li')!;
    expect(old.textContent).toContain('5,000 t, 2 of 9 orders on time when it was saved, 1 broken rule');
    const current = screen.getAllByRole('listitem').find((item) => within(item).queryByText('Current'))!;
    expect(current.textContent).toContain('3 of 3 orders on time');
    expect(current.textContent).not.toMatch(/saved|broken/);
  });

  it('starts a new plan from the one on screen, and keeps the way back', async () => {
    const campaigns = [{ grade: 'BR150', days: 4 }, { grade: 'VCR412', days: 18 }];                    // to the end of the month, as the page plans
    const plan = { ...savedPlan, request: { ...savedPlan.request, horizon_days: 22 }, draft: { ...savedPlan.draft, campaigns } };
    answer({ '/api/v1/plans/current': () => ({ plan, result: judged(plan.draft), problem: null }) });
    openPage(<PlanPage />);
    await waitFor(() => expect(bars()).toHaveLength(2));
    const before = bars();
    fireEvent.click(button('Make a new plan'));
    await waitFor(() => expect(screen.getByText('Not saved')).toBeTruthy());
    expect(lastSent('/api/v1/optimize')).toMatchObject({ start_date: '2026-12-10', horizon_days: 22, start_from: campaigns });
    expect(bars()[0]).toBe('VCR-412, 10 Dec to 15 Dec, 6 days');
    expect(region('Figures of the plan, compared with the plan before')).toBeTruthy();
    fireEvent.click(button('Back to the plan before'));
    expect(bars()).toEqual(before);
    expect(screen.getByText('Current plan')).toBeTruthy();
  });

  it('says so when there is nothing better than the plan on screen', async () => {
    answer({ '/api/v1/optimize': () => judged(savedPlan.draft) });
    await open();
    fireEvent.click(button('Make a new plan'));
    expect((await screen.findByRole('note')).textContent).toBe('The search came back to the schedule you had: there is no better one for these inputs.');
  });

  it('forgets the answer of a search that was stopped', async () => {
    let reply = (_: OptimizeResult) => {};
    answer({ '/api/v1/optimize': () => new Promise<OptimizeResult>((resolve) => { reply = resolve; }) });
    await open();
    fireEvent.click(button('Make a new plan'));
    fireEvent.click(await screen.findByRole('button', { name: 'Stop waiting for the plan' }));
    reply(judged({ campaigns: [{ grade: 'BR150', days: 9 }, { grade: 'VCR412', days: 1 }] }));
    await new Promise((resolve) => { setTimeout(resolve, 20); });
    expect(bars()).toEqual(PLAN);
    expect(button('Make a new plan')).toBeTruthy();
  });

  it('makes the first plan from the stock report, the orders and the forecast', async () => {
    const limit = { ...base.kpis, status: 'Feasible (time limit)' };
    answer({
      '/api/v1/plans/current': () => ({ plan: null, result: null, problem: null }),
      '/api/v1/stock': () => new Promise((resolve) => { setTimeout(() => resolve({ snapshot_date: '2026-12-09' }), 50); }),      // after the demand
      '/api/v1/optimize': () => judged({ campaigns: savedPlan.draft.campaigns }, { kpis: limit }),
    });
    openPage(<PlanPage />);
    await screen.findByText(/There is no plan yet/);
    await waitFor(() => expect(field('First day').value).toBe('2026-12-10'));              // the day after the stock report
    await waitFor(() => expect(region('Plan inputs').textContent).toContain('880 t in 2 months: 200 t of orders, shipped ones included, and 680 t of forecast above them'));
    fireEvent.click(button('Make the plan'));
    await waitFor(() => expect(bars()).toEqual(PLAN));
    expect(lastSent('/api/v1/optimize')).toMatchObject({
      start_date: '2026-12-10', horizon_days: 53, start_from: null,
      monthly_product_demand: { '2026-12-01': { 990101: 300 }, '2027-01-01': { 990101: 400, 990501: 140 } },
    });
    expect(screen.getByText(/The search ended at its limit of 60 seconds/)).toBeTruthy();
    expect(button('Save plan').disabled).toBe(false);
  });

  it('makes no plan for a forecast that could not be read', async () => {
    answer({
      '/api/v1/plans/current': () => ({ plan: null, result: null, problem: null }),
      '/api/v1/product-demand-grid': () => new Response(JSON.stringify({ detail: 'The forecast is not ready' }), { status: 503 }),
    });
    openPage(<PlanPage />);
    await screen.findByText('The forecast could not be loaded');
    expect(button('Make the plan').disabled).toBe(true);
    fireEvent.change(field('First day'), { target: { value: '' } });
    fireEvent.change(field('RX3-4, days since cleaning'), { target: { value: '12' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Orders only' }));
    expect(button('Make the plan').disabled).toBe(false);
    expect(field('RX3-4, days since cleaning').value).toBe('12');                          // an empty date does not start the form over
  });

  it('says why there is no plan, and offers what usually helps', async () => {
    const impossible = { ...base, status: 'infeasible', message: 'The reactors cannot be cleaned in time.' };
    answer({ '/api/v1/optimize': (body) => ((body as { holidays: string[] }).holidays.length ? impossible : judged(savedPlan.draft)) });
    await open();
    fireEvent.click(button(/^Plan inputs/));
    fireEvent.click(button('Add a holiday'));
    fireEvent.change(field('Holiday 1'), { target: { value: '2026-12-14' } });
    expect(screen.getByText('Changed since this plan was made')).toBeTruthy();
    fireEvent.click(button('Make a new plan'));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('No plan keeps every plant rule for these inputsThe reactors cannot be cleaned in time.'));
    expect(bars()).toEqual(PLAN);                                   // the plan on screen stays
    fireEvent.click(button('Without the holidays'));
    await waitFor(() => expect(screen.getByText('Not saved')).toBeTruthy());
    expect(lastSent('/api/v1/optimize').holidays).toEqual([]);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('names what a plan made for a scenario assumes, and plans without it', async () => {
    const plan = { ...savedPlan, request: { ...savedPlan.request, changes: { qc_days: 7 } } };
    answer({ '/api/v1/plans/current': () => ({ plan, result: base, problem: null }) });
    await open();
    expect(region('Plan inputs').textContent).toMatch(/Assumes: .*7 days/);
    fireEvent.focus(button(PLAN[0]));
    fireEvent.click(button('One day longer'));
    await screen.findByRole('region', { name: 'Impact of your changes' });
    expect(lastSent('/api/v1/optimize/evaluate').changes).toEqual({ qc_days: 7 });          // an edit is judged with it
    fireEvent.click(button('Plan without it'));
    fireEvent.click(button('Make a new plan'));
    await waitFor(() => expect(screen.getByText('Not saved')).toBeTruthy());
    expect(lastSent('/api/v1/optimize').changes).toBeUndefined();
  });

  it('has a tab for stock, forecast, output and rules', async () => {
    const checks: CheckItem[] = [{ level: 'ok', text: 'Every grade change is allowed' }, { level: 'conflict', text: 'BR150 changes on a Sunday', days: [3] }];
    answer({ '/api/v1/plans/current': () => ({ plan: savedPlan, result: { ...base, checks, conflicts: 1, assumptions: ['Lots leave QC after 5 days'] }, problem: null }) });
    openPage(<PlanPage />);
    const tab = async (name: RegExp) => fireEvent.click(await screen.findByRole('tab', { name }));
    await tab(/^Rules/);
    expect(within(region('Plant rules')).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['BR150 changes on a Sunday', 'Every grade change is allowed']);
    expect(region('Assumptions').textContent).toContain('Lots leave QC after 5 days');
    expect(button(/^BR150, 10 Dec to 13 Dec, 4 days, breaks a plant rule$/)).toBeTruthy();
    await tab(/^Stock/);
    expect(within(region('Projected stock per product')).getByRole('row', { name: /^BR150 MOCK-A/ }).textContent).toContain('1,020');
    await tab(/^Forecast/);
    expect(region('Forecast coverage').textContent).toContain('made for the actual orders only');
    await tab(/^Output by day/);
    expect(within(region('Output per product and day')).getByRole('row', { name: /^All products/ }).textContent).toContain('2,250');
  });
});

it('leads to the newest design in the lab', async () => {
  await open();
  const newest = VERSIONS.find((version) => version.status === 'final')!;
  expect(screen.getByRole('link', { name: 'Production plan lab' }).getAttribute('href')).toBe(`/optimize/lab/${newest.id}`);
});
