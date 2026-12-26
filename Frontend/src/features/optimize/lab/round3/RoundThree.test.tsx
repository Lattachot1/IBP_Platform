// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import LabVersionPage from '@/app/optimize/lab/[version]/page';
import type { Campaign } from '@/features/optimize/manualPlan';
import type { PlanChoice } from '@/features/plans/api';
import { fakeBackend, openPage, savedPlan } from '@/features/plans/testApp';
import { order, planResult } from '@/features/plans/testPlans';

const { sent, answer } = fakeBackend();
// the plans of this file begin on 10 December
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 7, 9) }); });
afterEach(() => { vi.useRealTimers(); });
const evaluated = () => (sent['/api/v1/optimize/evaluate'] ?? []).map((b) => (b.campaigns as Campaign[]).map((c) => `${c.grade} ${c.days}`).join(', '));
const asked = () => (sent['/api/v1/optimize/choices'] ?? []).flatMap((b) => b.choices as PlanChoice[]);
const open = async (version: string) => {
  openPage(<LabVersionPage params={{ version }} />);
  await screen.findByRole('region', { name: 'Figures of the plan' });
};
const details = () => within(screen.getByRole('complementary', { name: 'Details' }));
const pointer = (target: Element | Window, type: string, clientX: number, clientY = 300) => fireEvent(target, new MouseEvent(type, { bubbles: true, button: 0, clientX, clientY }));

const broken = [{ level: 'conflict' as const, text: 'BR150→VCR-412 on 15 Dec is not an allowed grade change', days: [5] }];
const ready = (campaigns: Campaign[], orders_on_time: number, days_changed: number) => ({ draft: { campaigns, cleanings: [], pair_plan: [] }, exact: false, days_changed, orders_on_time, late_tons: 0, total_tons: 0 });

/** VCR, then BR with a cleaning of RX3-4 from its first day on. */
function planWithCleaning() {
  const campaigns = [{ grade: 'VCR412', days: 8 }, { grade: 'BR150', days: 12 }];
  const result = planResult([order()], {}, campaigns);
  result.days.forEach((d, i) => { if (i >= 8 && i < 15) d.p2 = 'clean'; });
  const cleanings = [{ pair: 'RX3-4', start: 8 }];
  return { plan: { ...savedPlan, draft: { campaigns, cleanings, pair_plan: [] } }, result, problem: null };
}

describe.each(['F3', 'C3'])('design %s', (version) => {
  it('says what a length does before it is chosen, and takes the plan it leads to', async () => {
    await open(version);
    fireEvent.click(await details().findByRole('button', { name: '5 days: 2 orders on time, 1 fewer than now' }));
    await waitFor(() => expect(evaluated()).toContain('BR150 5, VCR412 5'));
    expect(asked()).toContainEqual({ campaigns: [{ grade: 'BR150', days: 5 }, { grade: 'VCR412', days: 5 }], keep: { grade: 'BR150', first: 0, last: 4, slide: 5 } });
    expect(await screen.findByText('What changed')).toBeTruthy();
    expect(screen.getByText('BR150 runs 5 days instead of 4: 10 to 14 Dec')).toBeTruthy();
    expect(screen.getByText('All plant rules are kept')).toBeTruthy();
  });

  it('gives the reason for a product that is not possible, and changes nothing', async () => {
    answer({ '/api/v1/optimize/choices': (body) => ({ choices: (body as { choices: PlanChoice[] }).choices.map(() => ({ orders_on_time: 0, late_tons: 0, breaks: ['BR150→VCR-412 falls on a weekend or holiday (12 Dec)'], plans: [] })) }) });
    await open(version);
    fireEvent.click(await details().findByRole('button', { name: 'VCR-412: not possible' }));
    expect(screen.getByText(/^VCR-412 is not possible here\. BR150 to VCR-412 on 12 Dec: not a working day\./)).toBeTruthy();
    expect(evaluated()).toEqual([]);
  });

  it('offers plans that keep the rules when a change broke one, and uses the chosen one', async () => {
    answer({
      '/api/v1/optimize/evaluate': (body) => {
        const { campaigns } = body as { campaigns: Campaign[] };
        return planResult([order()], { checks: campaigns[0].days === 5 ? broken : [] }, campaigns);
      },
      '/api/v1/optimize/choices': (body) => ({
        choices: (body as { choices: PlanChoice[] }).choices.map(() => ({
          orders_on_time: 1, late_tons: 0, breaks: [], plans: [ready([{ grade: 'BR150', days: 6 }, { grade: 'VCR412', days: 4 }], 1, 3), ready(savedPlan.draft.campaigns, 1, 0)],
        })),
      }),
    });
    await open(version);
    const run = screen.getAllByRole('button', { name: /^BR150, 10 (to 13 )?Dec/ })[0];
    fireEvent.keyDown(run, { key: 'ArrowRight' });
    await waitFor(() => expect(evaluated()).toContain('BR150 5, VCR412 5'));
    expect(await screen.findByText('1 plant rule broken')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Fix it' }));
    const layer = await screen.findByRole('dialog', { name: 'Plans that keep the plant rules' });
    // the plan before the change would only be an undo: it is not among them
    expect(await within(layer).findAllByRole('button', { name: 'Use this plan' })).toHaveLength(1);
    fireEvent.click(within(layer).getByRole('button', { name: 'Use this plan' }));
    await waitFor(() => expect(evaluated()).toContain('BR150 6, VCR412 4'));
    expect(await screen.findByText('All plant rules are kept')).toBeTruthy();
  });

  it('brings discarded changes back', async () => {
    await open(version);
    fireEvent.click(await details().findByRole('button', { name: /^5 days: 2 orders/ }));
    const discard = screen.getByRole('button', { name: 'Discard changes' }) as HTMLButtonElement;
    await waitFor(() => expect(discard.disabled).toBe(false));
    fireEvent.click(discard);
    expect(screen.getByText('1 change discarded.')).toBeTruthy();
    expect(discard.disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Bring it back' }));
    expect(discard.disabled).toBe(false);
    expect(details().getByText('5 days')).toBeTruthy();
  });

  it('shows what each first day of a cleaning does, and moves it', async () => {
    answer({ '/api/v1/plans/current': planWithCleaning });
    await open(version);
    fireEvent.keyDown((await screen.findAllByRole('button', { name: /^Cleaning of RX3-4, 18 to 24 Dec/ }))[0], { key: 'Enter' });
    expect(details().getByText('Cleaning of RX3-4')).toBeTruthy();
    fireEvent.click(details().getByRole('button', { name: 'Move to another day' }));
    const day = await screen.findByRole('button', { name: /^20 Dec: 2 orders on time/ });
    // the VCR products end the day before, and only BR150 may follow them
    expect(asked()).toContainEqual({ campaigns: [{ grade: 'VCR412', days: 10 }, { grade: 'BR150', days: 10 }], keep: { grade: 'VCR412', first: 0, last: 9, then: ['BR150'] } });
    fireEvent.click(day);
    await waitFor(() => expect(evaluated()).toContain('VCR412 10, BR150 10'));
  });

  it('asks again when the backend was away for a moment', async () => {
    let calls = 0;
    answer({ '/api/v1/optimize/choices': (body) => { calls += 1; if (calls === 1) throw new Error('offline'); return { choices: (body as { choices: PlanChoice[] }).choices.map(({ campaigns }) => ({ orders_on_time: 3, late_tons: 0, breaks: [], plans: [ready(campaigns!, 3, 1)] })) }; } });
    await open(version);
    expect(await details().findByRole('button', { name: '5 days: 3 orders on time, as many as now' }, { timeout: 6000 })).toBeTruthy();
  }, 10000);
});

it('timeline: a cleaning that is dropped on an impossible day goes to the nearest possible one, and the page says so', async () => {
  answer({
    '/api/v1/plans/current': planWithCleaning,
    '/api/v1/optimize/choices': (body) => ({
      choices: (body as { choices: PlanChoice[] }).choices.map(({ campaigns }) => ({ orders_on_time: 1, late_tons: 0, breaks: [], plans: campaigns![0].days === 10 ? [ready(campaigns!, 1, 2)] : [] })),
    }),
  });
  await open('F3');
  const cleaning = await screen.findByRole('button', { name: /^Cleaning of RX3-4/ });
  // a day is 42 px wide: 900 px less the names of the reactors, for 20 days
  pointer(cleaning, 'pointerdown', 400);
  pointer(window, 'pointermove', 400 + 3 * 42);
  pointer(window, 'pointerup', 400 + 3 * 42);
  expect(await screen.findByText('A cleaning from 21 Dec is not possible. It starts on 20 Dec, the nearest day that is.', {}, { timeout: 4000 })).toBeTruthy();
  expect(evaluated()).toContain('VCR412 10, BR150 10');
});

it('calendar: a new run is placed by a click on its first day', async () => {
  const withRun = [{ grade: 'BR150', days: 4 }, { grade: 'VCR412', days: 2 }, { grade: 'BR150', days: 4 }];
  answer({
    '/api/v1/optimize/choices': (body) => ({
      choices: (body as { choices: PlanChoice[] }).choices.map(({ keep }) => ({ orders_on_time: 4, late_tons: 0, breaks: [], plans: keep?.first === 6 ? [ready(withRun, 4, 4)] : [] })),
    }),
  });
  await open('C3');
  await details().findByRole('button', { name: /^5 days: not possible/ });
  fireEvent.click(details().getByRole('button', { name: 'Add a run' }));
  // BR150 is made on these two days already
  expect(screen.getByRole('button', { name: '10 Dec, already made' })).toBeTruthy();
  expect(await screen.findByRole('button', { name: '15 Dec: not possible' })).toBeTruthy();
  expect(await screen.findByText('16 Dec brings the most: 1 more order on time.', { exact: false })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '16 Dec: 4 orders on time, 1 more than now' }));
  await waitFor(() => expect(evaluated()).toContain('BR150 4, VCR412 2, BR150 4'));
  expect(await screen.findByText('BR150 added: 16 to 19 Dec, 4 days')).toBeTruthy();
  // the days are days again, not choices
  expect(screen.getByRole('button', { name: /^16 Dec: BR150/ })).toBeTruthy();
});
