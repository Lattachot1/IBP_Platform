// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import ScenariosPage from '@/app/scenarios/page';
import { fakeBackend, fresh, openPage } from '@/features/plans/testApp';

vi.mock('next/link', () => ({ default: ({ children, href }: { children: ReactNode; href: string }) => <a href={href}>{children}</a> }));

const { sent, answer } = fakeBackend();
const open = () => openPage(<ScenariosPage />);
const outcome = () => screen.getByRole('region', { name: 'Outcome' });

describe('Scenario studio', () => {
  it('shows the plan first, and on every card what the change would do to it', async () => {
    open();
    expect(await screen.findByRole('heading', { name: 'Nothing is changed' })).toBeTruthy();
    const stop = screen.getByRole('button', { name: /Plant stop/ });
    await waitFor(() => expect(stop.textContent).toContain('2 fewer orders on time'));
    expect(screen.getByRole('button', { name: /High price/ }).textContent).not.toContain('orders on time');
  });

  it('checks the kept plan at once, then a new plan, and saves that with what it assumes', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: /Plant stop/ }));
    await waitFor(() => expect(outcome().textContent).toContain('If the schedule stays as it is: 2 fewer orders on time'));
    fireEvent.click(within(outcome()).getByRole('button', { name: 'Make a new plan' }));
    await waitFor(() => expect(outcome().textContent).toContain('With a new plan: 1 fewer order on time. Planning again saves 1 order.'));
    expect(sent['/api/v1/optimize'][0].changes).toEqual({ plant_stops: [{ start: expect.any(String), days: 5, pair: null }] });
    expect(sent['/api/v1/optimize'][0].start_from).toEqual([{ grade: 'BR150', days: 4 }, { grade: 'VCR412', days: 6 }]);

    fireEvent.click(screen.getByRole('button', { name: 'Save the new plan' }));
    const dialog = screen.getByRole('dialog', { hidden: true });
    fireEvent.click(within(dialog).getByRole('checkbox', { hidden: true }));           // not the current plan
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save plan', hidden: true }));
    await waitFor(() => expect(sent['/api/v1/plans']).toHaveLength(1));
    const saved = sent['/api/v1/plans'][0] as unknown as { request: { changes: unknown }; draft: { campaigns: unknown[] }; current: boolean; note: string };
    expect(saved.request.changes).toEqual(sent['/api/v1/optimize'][0].changes);
    expect(saved.draft.campaigns).toEqual([{ grade: 'BR150', days: 4 }, { grade: 'VCR412', days: 6 }]);
    expect(saved.current).toBe(false);
    expect(saved.note).toContain('Assumes: The plant stops for 5 days');
  });

  it('moves an order, but not to a day before the plan', async () => {
    open();
    await screen.findByRole('heading', { name: 'Nothing is changed' });
    fireEvent.click(screen.getByRole('button', { name: 'Move or change an order' }));
    const dialog = screen.getByRole('dialog', { hidden: true });
    fireEvent.click(within(dialog).getByRole('button', { name: /SO-2\/10/, hidden: true }));
    const quick = (name: string) => within(dialog).getByRole('button', { name, hidden: true }) as HTMLButtonElement;
    expect([quick('2 weeks earlier').disabled, quick('1 week earlier').disabled]).toEqual([true, false]);        // due on the 20th, planned from the 10th
    fireEvent.click(quick('1 week earlier'));
    fireEvent.click(quick('Try it'));
    await waitFor(() => expect(outcome().textContent).toContain('1 fewer of the other orders on time. Order SO-2/10 is ready on 26 Dec, 6 days late.'));
    expect(sent['/api/v1/optimize/evaluate'].at(-1)!.changes).toEqual({ order_changes: [{ order_no: 'SO-2', item_no: 10, due_date: '2026-12-13' }] });
  });

  it('has nothing to plan again when only the price changes', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: /High price/ }));
    await waitFor(() => expect(outcome().textContent).toMatch(/less margin\. The schedule and the orders stay the same\./));
    expect(within(outcome()).queryByRole('button', { name: 'Make a new plan' })).toBeNull();
    expect(outcome().textContent).toContain('Nothing to plan again');
  });

  it('keeps a scenario to compare it later', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: /Slow QC/ }));
    await waitFor(() => expect(outcome().textContent).toContain('2 fewer orders on time'));
    fireEvent.click(screen.getByRole('button', { name: 'Keep to compare' }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }));
    const list = await screen.findByRole('region', { name: 'Kept scenarios' });
    expect(list.textContent).toContain('Quality control takes 7 days');
    fireEvent.click(screen.getByRole('button', { name: 'Back to the plan' }));
    expect(screen.getByRole('heading', { name: 'Nothing is changed' })).toBeTruthy();
    fireEvent.click(within(list).getByRole('button', { name: 'Quality control takes 7 days' }));
    await waitFor(() => expect(outcome().textContent).toContain('Quality control takes 7 days'));
  });

  it('says why no new plan was found', async () => {
    answer({ '/api/v1/optimize': () => ({ ...fresh, status: 'infeasible', days: [] }) });
    open();
    fireEvent.click(await screen.findByRole('button', { name: /Plant stop/ }));
    fireEvent.click(await within(outcome()).findByRole('button', { name: 'Make a new plan' }));
    expect((await screen.findByText('No schedule keeps every plant rule with these changes.')).getAttribute('role')).toBe('alert');
  });

  it('sends the reader to the production plan when there is none', async () => {
    answer({ '/api/v1/plans/current': () => ({ plan: null, result: null, problem: null }) });
    open();
    expect(await screen.findByText('There is no plan yet')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Go to the production plan' }).getAttribute('href')).toBe('/optimize');
  });
});
