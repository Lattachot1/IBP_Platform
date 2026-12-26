// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { economics } from '@/features/plans/testPlans';

import { getEconomics, type Economics } from '../api';
import { MarginOutlook } from './MarginOutlook';

vi.mock('../api', async (original) => ({ ...(await original<typeof import('../api')>()), getEconomics: vi.fn() }));
vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });

const cells = [
  { group_code: 'BR150', month: '2026-12-01', tons: 1000, ordered_tons: 0 },
  { group_code: 'VCR412', month: '2027-01-01', tons: 500, ordered_tons: 0 },
];

/** Butadiene moved by a percentage; selling prices stay. */
function answer(pct = 0): Economics {
  const base = economics();
  if (!pct) return base;
  const butadiene = Object.fromEntries(Object.entries(base.cases.base.butadiene).map(([month, usd]) => [month, usd * (1 + pct / 100)]));
  return { ...base, bd_change_pct: pct, cases: { ...base.cases, changed: { ...base.cases.base, butadiene } } };
}

afterEach(cleanup);

describe('MarginOutlook', () => {
  it('shows revenue and margin, the best product first', async () => {
    vi.mocked(getEconomics).mockImplementation(async (pct) => answer(pct));
    render(<MarginOutlook cells={cells} base={economics()} />);
    expect(await screen.findByText(/\$3.5M of revenue, of which \$2.0M stay after butadiene/)).toBeTruthy();
    const rows = within(screen.getByRole('region', { name: 'Margin per product group' })).getAllByRole('row').slice(1);
    expect(rows.map((row) => row.textContent)).toEqual(['VCR-412500$3,000$2,000$1.0M', 'BR1501,000$2,000$1,000$1.0M']);
  });

  it('answers what a higher butadiene price costs', async () => {
    vi.mocked(getEconomics).mockImplementation(async (pct) => answer(pct));
    render(<MarginOutlook cells={cells} base={economics()} />);
    await screen.findByText(/stay after butadiene/);
    fireEvent.change(screen.getByLabelText(/Butadiene, against/), { target: { value: '20' } });
    await waitFor(() => expect(getEconomics).toHaveBeenLastCalledWith(20));
    expect(await screen.findByText(/-\$300k against the forecast/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    await waitFor(() => expect(screen.queryByText(/against the forecast\)/)).toBeNull());
  });
});
