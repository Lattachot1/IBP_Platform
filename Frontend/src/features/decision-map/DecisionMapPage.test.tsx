// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import DecisionMapPage from '@/app/decision-map/page';
import { fakeBackend, openPage, savedPlan } from '@/features/plans/testApp';
import { planResult } from '@/features/plans/testPlans';

vi.mock('next/link', () => ({ default: ({ children, href }: { children: ReactNode; href: string }) => <a href={href}>{children}</a> }));

const { sent, answer } = fakeBackend();
const region = (name: string) => screen.getByRole('region', { name });
/** a part of the map */
const part = (name: string) => screen.getAllByRole('button', { name: new RegExp(`^${name}`) }).find((button) => button.hasAttribute('aria-pressed'))!;
const open = async () => {
  openPage(<DecisionMapPage />);
  await waitFor(() => expect(part('Margin over butadiene').textContent).toContain('$3.5M'));
};

describe('Decision map', () => {
  it('shows what stands behind each part and leads along the lines', async () => {
    await open();
    expect(part('Orders at the gate').textContent).toContain('3 of 3 on time');
    expect(region('Production plan, details').textContent).toContain('Which product runs on which day');
    fireEvent.click(within(region('Production plan, details')).getByRole('button', { name: 'Reactors' }));
    const reactors = region('Reactors, details');
    expect(part('Reactors').getAttribute('aria-pressed')).toBe('true');
    expect(reactors.textContent).toContain('VCR-412 needs all four reactors, at least 8 days in a row');
    expect(within(reactors).getByRole('region', { name: 'Plant stop' })).toBeTruthy();
    fireEvent.click(part('Selling prices'));
    fireEvent.click(within(region('Selling prices, details')).getByRole('button', { name: 'Change the butadiene price' }));
    fireEvent.click(within(region('Butadiene price, details')).getByRole('radio', { name: 'High' }));
    expect(part('Butadiene price').textContent).toContain('changed here');
    expect(part('Margin over butadiene').textContent).toContain('-$1.1M');
    expect(part('Orders at the gate').textContent).not.toContain('worse');                      // the plant does the same as before
    expect(screen.queryByRole('button', { name: 'Make a new plan' })).toBeNull();
  });

  it('lists every run of a product that is made more than once', async () => {
    const complaints = vi.spyOn(console, 'error');
    const twice = [{ grade: 'BR150', days: 2 }, { grade: 'VCR412', days: 6 }, { grade: 'BR150', days: 2 }];
    answer({ '/api/v1/plans/current': () => ({ plan: savedPlan, result: planResult(undefined, {}, twice), problem: null }) });
    openPage(<DecisionMapPage />);
    await waitFor(() => expect(within(region('Production plan, details')).getAllByRole('term').map((row) => row.textContent)).toEqual(['BR150', 'VCR-412', 'BR150']));
    expect(complaints).not.toHaveBeenCalled();
    complaints.mockRestore();
  });

  it('carries a change through the map, and shows what a new plan saves', async () => {
    await open();
    fireEvent.click(part('Quality control'));
    fireEvent.change(within(region('Quality control, details')).getByRole('slider'), { target: { value: 7 } });
    await waitFor(() => expect(part('Orders at the gate').textContent).toContain('-2 on time'));
    expect(sent['/api/v1/optimize/evaluate']).toContainEqual(expect.objectContaining({ changes: expect.objectContaining({ qc_days: 7 }) }));
    expect(part('Quality control').textContent).toContain('changed here');
    expect(part('Arrival').textContent).toContain('-2 as planned, worse than in the current plan');
    expect(document.querySelectorAll('.travels').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: 'Make a new plan' }));
    await waitFor(() => expect(part('Orders at the gate').textContent).toContain('-1 on time'));
    fireEvent.click(screen.getByRole('radio', { name: 'Current plan' }));
    expect(part('Orders at the gate').textContent).not.toContain('on time, worse');
    fireEvent.click(screen.getByRole('button', { name: 'Back to the plan' }));
    expect(screen.getByRole('heading', { name: 'Nothing is changed' })).toBeTruthy();
    expect(document.querySelectorAll('.travels')).toHaveLength(0);
  });

  it('ranks what moves the plan, and puts a step on the map', async () => {
    await open();
    const factors = region('What moves the plan most');
    const steps = () => within(factors).getAllByRole('button').map((button) => button.textContent);
    await waitFor(() => expect(steps().some((text) => text!.includes('...'))).toBe(false));
    expect(steps()).toContain('Plant stop: 5 days-2');
    fireEvent.click(within(factors).getByRole('radio', { name: 'Margin' }));
    expect(steps()[0]).toBe('Butadiene price: High-$1.1M');
    const low = within(factors).getByRole('button', { name: /Butadiene price: Low/ });
    fireEvent.click(low);
    expect(low.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('heading', { name: 'Butadiene price at the low end of the forecast' })).toBeTruthy();
    fireEvent.click(low);
    expect(screen.getByRole('heading', { name: 'Nothing is changed' })).toBeTruthy();
  });

  it('shows where the tons go, also as a table', async () => {
    await open();
    const tons = region('Where the tons go');
    expect(tons.textContent).toContain('2,350 t of rubber');                                        // 100 t in stock and 2,250 t made
    fireEvent.click(within(tons).getByRole('button', { name: 'Show as a table' }));
    const rows = within(tons).getAllByRole('row').map((row) => within(row).queryAllByRole('cell').map((cell) => cell.textContent));
    expect(rows).toContainEqual(['BR150', '50', '0', '1,020', '160', '0', '0', '910']);
    expect(rows.at(-1)).toEqual(['Together', '100', '0', '2,250', '200', '0', '0', '2,150']);
  });
});
