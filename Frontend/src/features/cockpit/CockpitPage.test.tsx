// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import CockpitPage from '@/app/page';
import { fakeBackend, openPage, savedPlan } from '@/features/plans/testApp';
import { order, planResult } from '@/features/plans/testPlans';

import type { FactoryDay } from './factory/types';

vi.mock('next/link', () => ({ default: ({ children, href }: { children: ReactNode; href: string }) => <a href={href}>{children}</a> }));
vi.mock('next/dynamic', () => ({ default: () => ({ day }: { day: FactoryDay }) => <p data-testid="plant">{day.pairs.map((pair) => pair.label).join(', ')}</p> }));

const { answer } = fakeBackend();
const open = () => openPage(<CockpitPage />);
const region = (name: string) => screen.getByRole('region', { name });
const brief = () => screen.getByText('Production plan brief').closest('article')!;

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-12T09:00:00') }); });
afterEach(() => { vi.useRealTimers(); });

describe('Executive cockpit', () => {
  it('says how the plan stands, what runs today and where orders are late', async () => {
    answer({ '/api/v1/plans/current': () => ({
      plan: savedPlan, problem: null,
      result: planResult([order(), order({ order_no: 'SO-2', open_tons: 30, due_date: '2026-12-17', ready_date: '2026-12-19', late_days: 2, status: 'late' }), order({ order_no: 'SO-3', material_no: '990501' })]),
    }) });
    open();
    await waitFor(() => expect(region('Figures').textContent).toContain('$60k'));                    // 30 t at $2,000
    expect(screen.getAllByText('2 of 3 orders are ready on time. The other 1, worth $60k, come late, most of them BR150 (1).')).toHaveLength(2);      // page and brief
    expect(screen.getByTestId('plant').textContent).toBe('RX1-2 BR150, RX3-4 not needed');
    expect(region('The plant').textContent).toContain('12 Dec, today: BR150 is running.');
    const products = within(region('Orders on time and late')).getAllByRole('listitem').map((item) => item.textContent);
    expect(products).toEqual(['BR1501 late of 2', 'VCR-412all 1 on time']);
  });

  it('opens the answers below the event that is picked, and every figure follows', async () => {
    open();
    const stop = await screen.findByRole('button', { name: /^Plant stop/ });
    await waitFor(() => expect(stop.textContent).toContain('2 fewer orders on time'));
    fireEvent.click(stop);
    await waitFor(() => expect(region('Risks').textContent).toContain('If the schedule stays as it is: 2 fewer orders on time'));
    expect(stop.getAttribute('aria-expanded')).toBe('true');
    expect(region('Figures').textContent).toContain('1of 3');
    expect(brief().textContent).toContain('Compared with: The plant stops for 5 days');

    fireEvent.click(within(region('Risks')).getByRole('button', { name: 'Make a new plan' }));
    await waitFor(() => expect(screen.getByRole('radio', { name: 'New plan' })).toHaveProperty('checked', true));
    expect(region('Figures').textContent).toContain('2of 3');
    fireEvent.click(screen.getByRole('radio', { name: 'Current plan' }));
    expect(region('Figures').textContent).toContain('3of 3');

    fireEvent.click(stop);                                                                           // picked again: back to the plan
    expect(stop.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('radio', { name: 'Current plan' })).toBeNull();
  });

  it('keeps what was said about a decision, also for the brief', async () => {
    open();
    const decisions = await screen.findByRole('region', { name: 'Decisions' });
    await waitFor(() => expect(decisions.textContent).toContain('margin depend on the butadiene price'));
    fireEvent.click(within(decisions).getByRole('checkbox', { name: /Discussed: .*butadiene price/ }));
    fireEvent.change(within(decisions).getByRole('textbox', { name: /Note: .*butadiene price/ }), { target: { value: 'Ask two suppliers' } });
    expect(brief().textContent).toMatch(/Discussed\.Note: Ask two suppliers/);
    expect(window.localStorage.getItem('ibp.decisions')).toContain('Ask two suppliers');
  });

  it('presents one chapter after the other', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Present' }));
    const dialog = screen.getByRole('dialog', { name: 'Executive cockpit' });
    const chapter = () => within(dialog).getByRole('heading', { level: 1 }).textContent;
    expect(chapter()).toBe('Where we stand');
    expect(screen.queryAllByTestId('plant')).toHaveLength(1);                                          // not a second one behind it
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(chapter()).toBe('What could change');
    fireEvent.click(within(dialog).getByRole('button', { name: 'What to decide' }));
    fireEvent.keyDown(within(dialog).getAllByRole('textbox')[0], { key: 'ArrowLeft' });                  // the arrow belongs to the note
    expect(chapter()).toBe('What to decide');
    await act(async () => { fireEvent.keyDown(document.body, { key: 'Escape' }); });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.documentElement.style.fontSize).toBe('');
  });
});
