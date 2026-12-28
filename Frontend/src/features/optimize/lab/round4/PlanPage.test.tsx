// @vitest-environment jsdom
import { configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import LabVersionPage from '@/app/optimize/lab/[version]/page';
import type { Campaign } from '@/features/optimize/manualPlan';
import type { PlanChoice } from '@/features/plans/api';
import { fakeBackend, openPage, savedPlan } from '@/features/plans/testApp';
import { order, planResult } from '@/features/plans/testPlans';

const { sent, answer } = fakeBackend();
// a whole page with a calendar: looking for a button by its name takes a while
configure({ asyncUtilTimeout: 4000 });
// the plans of this file begin on 10 December
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 7, 9) }); });
afterEach(() => { vi.useRealTimers(); });
const evaluated = () => (sent['/api/v1/optimize/evaluate'] ?? []).map((b) => (b.campaigns as Campaign[]).map((c) => `${c.grade} ${c.days}`).join(', '));
const asked = () => (sent['/api/v1/optimize/choices'] ?? []).flatMap((b) => b.choices as PlanChoice[]);
const open = async (view: 'timeline' | 'calendar' | 'list') => {
  window.localStorage.setItem('plan-view', view);
  openPage(<LabVersionPage params={{ version: 'FC8' }} />);
  await screen.findByRole('region', { name: view === 'timeline' ? 'Schedule and charts' : view === 'calendar' ? 'Calendar' : 'Runs' });
};
const details = () => within(screen.getByRole('complementary', { name: 'Details' }));
const pointer = (target: Element | Window, type: string, clientX: number, clientY = 300) => fireEvent(target, new MouseEvent(type, { bubbles: true, button: 0, clientX, clientY }));
const run = (name: RegExp) => screen.getAllByRole('button', { name })[0];
const ready = (campaigns: Campaign[], orders_on_time = 2, more = {}) => ({ draft: { campaigns, cleanings: [], pair_plan: [] }, exact: false, days_changed: 2, orders_on_time, late_tons: 0, total_tons: 0, ...more });
const judging = (plansOf: (choice: PlanChoice) => ReturnType<typeof ready>[]) => (body: unknown) =>
  ({ choices: (body as { choices: PlanChoice[] }).choices.map((choice) => ({ orders_on_time: 2, late_tons: 0, breaks: [], plans: plansOf(choice) })) });

/** BR150, VCR, BR150: a run in the middle that can move. */
function threeRuns() {
  const campaigns = [{ grade: 'BR150', days: 5 }, { grade: 'VCR412', days: 8 }, { grade: 'BR150', days: 7 }];
  return { plan: { ...savedPlan, draft: { campaigns, cleanings: [], pair_plan: [] } }, result: planResult([order()], {}, campaigns), problem: null };
}

describe.each(['timeline', 'calendar'] as const)('the %s', (view) => {
  it('says how many tons a run makes, also a short one', async () => {
    const campaigns = [{ grade: 'BR150', days: 5 }, { grade: 'VCR412', days: 2 }, { grade: 'BR150', days: 13 }];
    answer({ '/api/v1/plans/current': () => ({ plan: { ...savedPlan, draft: { campaigns, cleanings: [], pair_plan: [] } }, result: planResult([order()], {}, campaigns), problem: null }) });
    await open(view);
    // 80 t on the day it takes over, 230 t, and 100 t on the day it hands over
    const short = run(/^VCR-412, 15 to 16 Dec, 2 days, 410 t$/);
    expect(short.textContent).toContain('410 t');
    expect(run(/^BR150, 10 to 14 Dec, 5 days, 1,250 t$/).textContent).toContain('1,250 t');
  });

  it('keeps what was set when something else changes, and lets go of it', async () => {
    answer({ '/api/v1/plans/current': threeRuns });
    await open(view);
    fireEvent.keyDown(run(/^VCR-412, 15/), { key: 'Enter' });
    fireEvent.click(await details().findByRole('button', { name: /^9 days: 2 orders/ }));
    await waitFor(() => expect(evaluated()).toContain('BR150 5, VCR412 9, BR150 6'));
    expect(await details().findByText(/^You set at least 9 days\./)).toBeTruthy();
    expect(run(/^VCR-412, .*, set by you$/)).toBeTruthy();
    // the next questions carry it along
    fireEvent.keyDown(run(/^BR150, 10/), { key: 'Enter' });
    const held = { grade: 'VCR412', first: 5, last: 13, start: false, least: true, most: false };
    await waitFor(() => expect(asked()).toContainEqual(expect.objectContaining({ keep: expect.objectContaining({ grade: 'BR150', first: 0 }), held: [held] })));
    fireEvent.keyDown(run(/^VCR-412, 15/), { key: 'Enter' });
    fireEvent.click(details().getByRole('button', { name: 'Let go' }));
    expect(details().queryByText(/^You set/)).toBeNull();
    expect(screen.queryByRole('button', { name: /set by you$/ })).toBeNull();
  });

  it('remembers a press that comes before the answer', async () => {
    answer({ '/api/v1/plans/current': threeRuns });
    await open(view);
    fireEvent.keyDown(run(/^VCR-412, 15/), { key: 'Enter' });
    fireEvent.click(details().getByRole('button', { name: '9 days: not worked out yet' }));
    expect(evaluated()).toEqual([]);
    await waitFor(() => expect(evaluated()).toEqual(['BR150 5, VCR412 9, BR150 6']));
    // a day, too
    fireEvent.click(details().getByRole('button', { name: 'Move to another day' }));
    fireEvent.click(run(/^17 Dec: not worked out yet$/));
    await waitFor(() => expect(evaluated()).toHaveLength(2));
    expect(evaluated()[1]).toMatch(/^BR150 7, VCR412 9/);
  });

  it('says before the click what would be taken back', async () => {
    answer({
      '/api/v1/plans/current': threeRuns,
      '/api/v1/optimize/choices': judging(({ campaigns, held }) => [ready(held?.length ? [{ grade: 'BR150', days: 4 }, { grade: 'VCR412', days: 8 }, { grade: 'BR150', days: 8 }] : campaigns!, 2, { undoes: (held ?? []).map((_, i) => i) })]),
    });
    await open(view);
    fireEvent.keyDown(run(/^VCR-412, 15/), { key: 'Enter' });
    fireEvent.click(await details().findByRole('button', { name: /^9 days: 2 orders/ }));
    await waitFor(() => expect(evaluated()).toContain('BR150 5, VCR412 9, BR150 6'));
    fireEvent.keyDown(run(/^BR150, 10/), { key: 'Enter' });
    const choice = await details().findByRole('button', { name: /^4 days: 2 orders on time.*and it changes other runs$/ });
    fireEvent.pointerMove(choice);
    expect(await screen.findByText('VCR-412 runs 8 days, you had set 9')).toBeTruthy();
    // and it asks first
    const before = evaluated().length;
    fireEvent.click(choice);
    const question = () => within(screen.getByRole('dialog', { name: 'Other runs change, too' }));
    expect(question().getByText(/^Nothing is changed yet\./)).toBeTruthy();
    fireEvent.click(question().getByRole('button', { name: 'Leave the plan as it is' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(evaluated().length).toBe(before);
    // there is a way for whoever lets go of the nine days, and one for whoever does not
    fireEvent.click(choice);
    expect(await question().findByText('Lets go of what you have set')).toBeTruthy();
    // it is done all the same when the planner says so, and the page says what went back
    fireEvent.click(question().getAllByRole('button', { name: 'Use this plan' })[0]);
    expect(await screen.findByText('VCR-412 runs 8 days, you had set 9.')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('puts a run that is dropped on an impossible day on the nearest possible one, or where the planner insists', async () => {
    const moved = (days: number) => [{ grade: 'BR150', days: 5 + days }, { grade: 'VCR412', days: 8 }, { grade: 'BR150', days: 7 - days }];
    answer({
      '/api/v1/plans/current': threeRuns,
      '/api/v1/optimize/choices': judging(({ campaigns, keep }) => (keep?.was === undefined ? [ready(campaigns!)] : keep.first === 7 ? [ready(moved(2))] : [])),
    });
    await open(view);
    const vcr = run(/^VCR-412, 15/);
    vcr.focus();
    fireEvent.keyDown(vcr, { key: 'Enter' });
    // as with the pointer: one day further is not possible, two are
    fireEvent.keyDown(run(/^VCR-412, 15/), { key: 'ArrowRight', shiftKey: true });
    expect(await screen.findByText(/^VCR-412 from 16 Dec is not possible\..* It starts on 17 Dec, the nearest day that is possible\.$/)) .toBeTruthy();
    expect(evaluated()).toContain('BR150 7, VCR412 8, BR150 5');
    fireEvent.click(screen.getByRole('button', { name: 'Use 16 Dec anyway' }));
    await waitFor(() => expect(evaluated()).toContain('BR150 6, VCR412 8, BR150 6'));
  });

  it('undoes everything at once, and brings it back', async () => {
    await open(view);
    fireEvent.click(await details().findByRole('button', { name: /^5 days: 2 orders/ }));
    const all = screen.getByRole('button', { name: 'Undo all' }) as HTMLButtonElement;
    await waitFor(() => expect(all.disabled).toBe(false));
    fireEvent.click(all);
    expect(screen.getByText('1 change undone. This is the plan as it was opened.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Bring it back' }));
    expect(screen.getByText('BR150 runs 5 days, was 4: 10 to 14 Dec')).toBeTruthy();
    // the button itself is the way back, too, for as long as nothing else was changed
    fireEvent.click(screen.getByRole('button', { name: 'Undo all' }));
    expect(screen.queryByText('BR150 runs 5 days, was 4: 10 to 14 Dec')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Redo all' }));
    expect(screen.getByText('BR150 runs 5 days, was 4: 10 to 14 Dec')).toBeTruthy();
    expect(screen.queryByText(/^1 change undone/)).toBeNull();
  });
});

it('shows the same plan in both views, and remembers the one that was used', async () => {
  await open('timeline');
  expect(screen.getByRole('region', { name: 'Schedule and charts' })).toBeTruthy();
  fireEvent.click(screen.getByRole('radio', { name: 'Calendar' }));
  expect(screen.getByRole('region', { name: 'Calendar' })).toBeTruthy();
  expect(screen.queryByRole('region', { name: 'Schedule and charts' })).toBeNull();
  expect(window.localStorage.getItem('plan-view')).toBe('calendar');
});

it('a run that is dragged goes where it is dropped', async () => {
  answer({ '/api/v1/plans/current': threeRuns });
  await open('timeline');
  const vcr = run(/^VCR-412, 15/);
  const before = asked().length;
  pointer(vcr, 'pointerdown', 400);
  // a day is 42 px wide: 900 px less the names of the reactors, for 20 days
  pointer(window, 'pointermove', 400 + 2 * 42);
  await waitFor(() => expect(asked().slice(before)).toContainEqual(expect.objectContaining({ keep: { grade: 'VCR412', first: 7, last: 14, was: 5 } })));
  pointer(window, 'pointerup', 400 + 2 * 42);
  await waitFor(() => expect(evaluated()).toContain('BR150 7, VCR412 8, BR150 5'));
  expect(await details().findByText(/^You set a start on 17 Dec and at least 8 days\./)).toBeTruthy();
});

it('has the details of the plan below: orders, stock, rules', async () => {
  await open('timeline');
  for (const name of ['All orders', 'Stock', 'Forecast', 'Output by day', 'Plant rules']) expect(screen.getByRole('tab', { name: new RegExp(`^${name}`) })).toBeTruthy();
  const print = vi.fn();
  vi.stubGlobal('print', print);
  fireEvent.click(screen.getByRole('button', { name: 'Print' }));
  await waitFor(() => expect(print).toHaveBeenCalled());
});

it('lists every run with its dates; a click on one opens what can be done with it', async () => {
  answer({ '/api/v1/plans/current': threeRuns });
  await open('list');
  const runs = within(screen.getByRole('region', { name: 'Runs' }));
  fireEvent.click(runs.getByText('VCR-412'));
  expect(runs.getByRole('button', { name: 'VCR-412' }).getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(await details().findByRole('button', { name: /^9 days: 2 orders/ }));
  await waitFor(() => expect(evaluated()).toContain('BR150 5, VCR412 9, BR150 6'));
  expect(await runs.findByLabelText('Set by you')).toBeTruthy();
});

it('shows where the tons and the margin come from, and what the changes did to them', async () => {
  answer({ '/api/v1/plans/current': threeRuns });
  await open('timeline');
  const [figure] = await screen.findAllByTitle('Tons and margin of each product');
  fireEvent.click(figure);
  // 11 days of 230 t, and 100 t and 80 t on the days of a change
  const line = () => screen.getByRole('row', { name: /^BR150 / }).textContent;
  expect(line()).toBe('BR1502,710$1,000$2.7M');
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  fireEvent.keyDown(run(/^VCR-412, 15/), { key: 'Enter' });
  fireEvent.click(await details().findByRole('button', { name: /^9 days: 2 orders/ }));
  await waitFor(() => expect(run(/^VCR-412, 15 to 23/)).toBeTruthy());
  await waitFor(() => expect(evaluated()).toContain('BR150 5, VCR412 9, BR150 6'));
  fireEvent.click((await screen.findAllByTitle('Tons and margin of each product'))[0]);
  await waitFor(() => expect(line()).toBe('BR1502,480-230$1,000$2.5M-$230k'));
});

it('says what the last of several changes did', async () => {
  answer({ '/api/v1/plans/current': threeRuns });
  await open('timeline');
  for (const days of [9, 10]) {
    fireEvent.keyDown(run(/^VCR-412, 15/), { key: 'Enter' });
    fireEvent.click(await details().findByRole('button', { name: new RegExp(`^${days} days: 2 orders`) }));
    await waitFor(() => expect(evaluated().some((plan) => plan.includes(`VCR412 ${days}`))).toBe(true));
    await waitFor(() => expect(run(/^VCR-412, .*set by you$/).getAttribute('aria-label')).toContain(`${days} days`));
  }
  expect(await screen.findByText(/The last one alone: as many on time/)).toBeTruthy();
});

it('asks before a run further off gets shorter, not for the one beside it', async () => {
  const four = [{ grade: 'BR150', days: 5 }, { grade: 'VCR412', days: 4 }, { grade: 'VCR617', days: 4 }, { grade: 'BR150', days: 7 }];
  answer({
    '/api/v1/plans/current': () => ({ plan: { ...savedPlan, draft: { campaigns: four, cleanings: [], pair_plan: [] } }, result: planResult([order()], {}, four), problem: null }),
    // one day more takes three from the run beside it, two days more take three from the last run
    '/api/v1/optimize/choices': judging(({ campaigns, keep }) => (keep?.grade === 'VCR412' && keep.last - keep.first === 4
      ? [ready([{ grade: 'BR150', days: 5 }, { grade: 'VCR412', days: 5 }, { grade: 'VCR617', days: 1 }, { grade: 'BR150', days: 9 }])]
      : keep?.grade === 'VCR412' && keep.last - keep.first === 5
        ? [ready([{ grade: 'BR150', days: 5 }, { grade: 'VCR412', days: 6 }, { grade: 'VCR617', days: 5 }, { grade: 'BR150', days: 4 }])]
        : [ready(campaigns ?? four)])),
  });
  await open('timeline');
  fireEvent.keyDown(run(/^VCR-412, 15/), { key: 'Enter' });
  expect((await details().findByRole('button', { name: /^5 days: 2 orders on time/ })).getAttribute('aria-label')).not.toContain('changes other runs');
  fireEvent.click(await details().findByRole('button', { name: /^6 days: 2 orders on time.*and it changes other runs$/ }));
  const question = within(await screen.findByRole('dialog', { name: 'Other runs change, too' }));
  // the cost once, in big letters
  expect(question.getAllByText(/^BR150 runs 4 days, was 7/)).toHaveLength(1);
  expect(evaluated()).toEqual([]);
  fireEvent.click(question.getByRole('button', { name: 'Use this plan' }));
  await waitFor(() => expect(evaluated()).toEqual(['BR150 5, VCR412 6, VCR617 5, BR150 4']));
});

it('says why some days are not possible, without pointing at them', async () => {
  answer({ '/api/v1/plans/current': threeRuns, '/api/v1/optimize/choices': judging(({ campaigns, keep }) => (keep?.first === 6 ? [] : [ready(campaigns!)])) });
  await open('timeline');
  fireEvent.keyDown(run(/^VCR-412, 15/), { key: 'Enter' });
  fireEvent.click(details().getByRole('button', { name: 'Move to another day' }));
  expect(await details().findByText('No on 16 Dec:')).toBeTruthy();
});

it('does not count the run itself as one that gets shorter', async () => {
  answer({
    '/api/v1/plans/current': threeRuns,
    // three days less, and on later dates: the first run only gets longer
    '/api/v1/optimize/choices': judging(() => [ready([{ grade: 'BR150', days: 8 }, { grade: 'VCR412', days: 5 }, { grade: 'BR150', days: 7 }])]),
  });
  await open('timeline');
  fireEvent.keyDown(run(/^VCR-412, 15/), { key: 'Enter' });
  const shorter = await details().findByRole('button', { name: /^7 days: 2 orders on time/ });
  expect(shorter.getAttribute('aria-label')).not.toContain('changes other runs');
});

it('asks before a whole run goes away', async () => {
  const four = () => {
    const campaigns = [{ grade: 'BR150', days: 5 }, { grade: 'VCR412', days: 8 }, { grade: 'BR150', days: 5 }, { grade: 'VCR412', days: 2 }];
    return { plan: { ...savedPlan, draft: { campaigns, cleanings: [], pair_plan: [] } }, result: planResult([order()], {}, campaigns), problem: null };
  };
  answer({
    '/api/v1/plans/current': four,
    '/api/v1/optimize/choices': judging(() => [ready([{ grade: 'BR150', days: 5 }, { grade: 'VCR412', days: 9 }, { grade: 'BR150', days: 6 }])]),
  });
  await open('timeline');
  fireEvent.keyDown(run(/^VCR-412, 15/), { key: 'Enter' });
  fireEvent.click(await details().findByRole('button', { name: /^9 days: 2 orders/ }));
  const question = within(await screen.findByRole('dialog', { name: 'Other runs change, too' }));
  expect(question.getByText('VCR-412 of 28 to 29 Dec is gone')).toBeTruthy();
  expect(question.getByText(/^Nothing is changed yet\. This is the best plan for the orders that was found\.$/)).toBeTruthy();
  expect(evaluated()).toEqual([]);
  fireEvent.click(question.getByRole('button', { name: 'Use this plan' }));
  await waitFor(() => expect(evaluated()).toEqual(['BR150 5, VCR412 9, BR150 6']));
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('keeps the main buttons at hand while the panel is below the screen', async () => {
  answer({ '/api/v1/plans/current': threeRuns });
  const place = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const top = this.getAttribute('aria-label') === 'Details' ? 2000 : 0;
    return { x: 0, y: top, left: 0, right: 0, top, bottom: top, width: 0, height: 0, toJSON: () => ({}) };
  });
  try {
    await open('timeline');
    const bar = () => screen.queryByRole('region', { name: 'Change it here' });
    // not for what the page opens with
    expect(bar()).toBeNull();
    fireEvent.keyDown(run(/^VCR-412, 15/), { key: 'Enter' });
    expect(within(bar()!).getByText('VCR-412, 8 days')).toBeTruthy();
    fireEvent.click(within(bar()!).getByRole('button', { name: 'One day longer' }));
    await waitFor(() => expect(evaluated()).toEqual(['BR150 5, VCR412 9, BR150 6']));
    fireEvent.click(within(bar()!).getByRole('button', { name: 'Close' }));
    expect(bar()).toBeNull();
  } finally {
    place.mockRestore();
  }
});

describe('all products', () => {
  const charts = () => screen.queryAllByRole('img', { name: /^Stock of .* and orders waiting/ }).length;
  const products = () => within(screen.getByRole('group', { name: 'Product' }));

  it.each(['timeline', 'calendar'] as const)('are on show together in the %s, also beside the details of a run', async (view) => {
    answer({ '/api/v1/plans/current': threeRuns });
    await open(view);
    expect(charts()).toBe(1);
    fireEvent.click(details().getByRole('button', { name: 'All products' }));
    expect(details().getByRole('heading', { name: 'All products' })).toBeTruthy();
    expect(within(details().getByRole('table', { name: 'All products' })).getAllByRole('row').map((row) => row.textContent)).toEqual([
      'ProductLate, tLate ordersNext run', 'BR15000 of 110 to 14 Dec', 'VCR-41200 of 015 to 22 Dec', 'Together00 of 1',
    ]);
    expect(screen.getByRole('img', { name: /^Stock of all products together/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'One by one' }));
    expect(charts()).toBe(2);
    expect(screen.getByRole('region', { name: 'Orders of all products' })).toBeTruthy();
    expect(products().getByRole('button', { name: /^All products/ }).getAttribute('aria-pressed')).toBe('true');
    // nothing in the plan is chosen
    expect(run(/^VCR-412, 15/).getAttribute('aria-pressed')).toBe('false');

    // a run can be changed with every product in view
    fireEvent.keyDown(run(/^VCR-412, 15/), { key: 'Enter' });
    expect(charts()).toBe(2);
    fireEvent.click(await details().findByRole('button', { name: /^9 days: 2 orders/ }));
    await waitFor(() => expect(evaluated()).toEqual(['BR150 5, VCR412 9, BR150 6']));
    expect(charts()).toBe(2);

    // and back to one product
    fireEvent.click(screen.getByRole('button', { name: /^BR150, .*: show only this product$/ }));
    expect(charts()).toBe(1);
    expect(details().getByRole('heading', { name: 'BR150' })).toBeTruthy();
    expect(products().getByRole('button', { name: /^BR150/ }).getAttribute('aria-pressed')).toBe('true');
  });

  it('keep the day with two products and the reactors in sight', async () => {
    answer({ '/api/v1/plans/current': threeRuns });
    await open('timeline');
    fireEvent.keyDown(run(/^VCR-412, 15/), { key: 'Enter' });
    expect(details().getByText('15 Dec makes two products: 100 t of BR150, then 80 t of VCR-412')).toBeTruthy();
    expect(details().getByText(/^on (RX|all 4 reactors)/)).toBeTruthy();
    expect(screen.getAllByRole('img', { name: /^RX\d-\d: VCR-412, 15 to 23 Dec$/ }).length).toBeGreaterThan(0);
  });

  it('stay on show in the other views, and end the choice of a day', async () => {
    answer({ '/api/v1/plans/current': threeRuns });
    await open('timeline');
    fireEvent.click(details().getByRole('button', { name: 'Add a run' }));
    fireEvent.click(products().getByRole('button', { name: /^All products/ }));
    expect(details().queryByText(/^Pick its first day/)).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'List' }));
    expect(details().getByRole('heading', { name: 'All products' })).toBeTruthy();
    fireEvent.click(details().getByRole('button', { name: 'VCR-412' }));
    expect(details().getByRole('heading', { name: 'VCR-412' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Orders of the product' })).toBeTruthy();
  });
});

describe('the output by day', () => {
  it('shows a block for each day, two on a day with two products, and opens a product into its types', async () => {
    answer({ '/api/v1/plans/current': threeRuns });
    await open('list');
    fireEvent.click(screen.getByRole('tab', { name: 'Output by day' }));
    const table = within(screen.getByRole('region', { name: 'Output by day' }));
    const row = (name: RegExp) => within(table.getByRole('row', { name }));
    // 15 Dec goes over from one product to the other
    expect(row(/^BR150/).getByTitle(/^15 Dec: 100 t of BR150, on /).textContent).toBe('100');
    expect(row(/^VCR-412/).getByTitle(/^15 Dec: 80 t of VCR-412, on /).textContent).toBe('80');
    expect(row(/^VCR-412/).getByTitle('16 Dec: 230 t of VCR-412, on all 4 reactors')).toBeTruthy();
    expect(row(/^All products/).getByTitle('15 Dec makes two products: 100 t of BR150, then 80 t of VCR-412').textContent).toBe('180');
    // the reactors of the days, without a break
    expect(row(/^Reactors/).getAllByTitle(/^Made on /).map((stretch) => stretch.textContent)).toEqual(['RX1-2', 'all 4', 'RX1-2']);

    const rows = () => table.getAllByRole('row').length;
    const closed = rows();
    fireEvent.click(table.getByRole('button', { name: 'VCR-412' }));
    expect(rows()).toBe(closed + 1);
    fireEvent.click(table.getByRole('button', { name: 'Show all types' }));
    expect(rows()).toBe(closed + 2);
    fireEvent.click(table.getByRole('button', { name: 'Hide the types' }));
    expect(rows()).toBe(closed);
  });
});
