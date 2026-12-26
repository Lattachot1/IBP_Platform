// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import PlanDesignsPage from '@/app/optimize/designs/page';
import { fakeBackend, openPage } from '@/features/plans/testApp';

const { sent } = fakeBackend();
const evaluated = () => sent['/api/v1/optimize/evaluate'] ?? [];
const open = async (design: number | string) => {
  window.history.replaceState(null, '', `/optimize/designs?design=${design}`);
  openPage(<PlanDesignsPage />);
  await screen.findByRole('region', { name: 'Figures of the plan' });
};

describe('designs of the production plan', () => {
  beforeEach(() => window.history.replaceState(null, '', '/'));

  it.each([1, 2])('design %i: a click on a run brings up its product', async (design) => {
    await open(design);
    fireEvent.click(screen.queryAllByRole('button', { name: /^VCR-412/ })[0]);
    expect(await screen.findByRole('img', { name: /Stock of VCR412/ })).toBeTruthy();
    expect(screen.getByRole('img', { name: /Orders of VCR412 by loading date/ })).toBeTruthy();
  });

  it('one board: a click opens the run, a cleaning or a day on top, Escape closes it', async () => {
    await open(4);
    fireEvent.keyDown(screen.getByRole('button', { name: /^VCR-412, 14 Dec to 19 Dec, 6 days/ }), { key: 'Enter' });
    const card = await screen.findByRole('dialog', { name: 'Run of VCR-412' });
    expect(within(card).getByRole('img', { name: /Stock of VCR412/ })).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Thursday 10 Dec' }));
    expect(within(await screen.findByRole('dialog', { name: 'Thursday 10 Dec' })).getByText('Makes BR150')).toBeTruthy();
  });

  it('one board: a run dragged down gets the product of that row', async () => {
    await open(4);
    const run = screen.getByRole('button', { name: /^BR150, 10 Dec/ });
    fireEvent.mouseDown(run);
    fireEvent(run, new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 300, clientY: 300 }));
    fireEvent(window, new MouseEvent('pointermove', { clientX: 300, clientY: 352 }));
    fireEvent(window, new MouseEvent('pointerup', { clientX: 300, clientY: 352 }));
    await waitFor(() => expect(evaluated().some((b) => JSON.stringify(b.campaigns) === '[{"grade":"VCR412","days":10}]')).toBe(true));
  });

  it('queue: + makes a run longer, and a new product can go between two others', async () => {
    await open('a');
    fireEvent.click(screen.getByRole('button', { name: 'BR150 one day longer' }));
    await waitFor(() => expect(evaluated().some((b) => JSON.stringify(b.campaigns) === '[{"grade":"BR150","days":5},{"grade":"VCR412","days":5}]')).toBe(true));
    fireEvent.click(await screen.findByRole('button', { name: /^Add a product on/ }));
    expect(screen.getByRole('heading', { name: /^Add a product from/ })).toBeTruthy();
  });

  it('queue: a card dragged away from between two runs of one product keeps all cards on show', async () => {
    await open('c');
    fireEvent.change(screen.getByRole('slider', { name: 'Day of the plan' }), { target: { value: '6' } });
    fireEvent.click(within(screen.getByRole('region', { name: 'Change the plan' })).getByRole('button', { name: /^BR150:/ }));
    fireEvent.click(screen.getByRole('radio', { name: 'A. Queue' }));
    const cards = () => screen.getAllByRole('button', { name: /one day longer$/ }).length;
    expect(cards()).toBe(3);
    const vcr = screen.getByRole('button', { name: /^VCR-412, 14 Dec to 15 Dec/ });
    fireEvent(vcr, new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 300, clientY: 300 }));
    fireEvent(window, new MouseEvent('pointermove', { clientX: 300, clientY: 404 }));
    // the two runs of BR150 become one when the card is let go
    await waitFor(() => expect(evaluated().some((b) => JSON.stringify(b.campaigns) === '[{"grade":"BR150","days":4},{"grade":"BR150","days":4},{"grade":"VCR412","days":2}]')).toBe(true));
    expect(cards()).toBe(3);
    fireEvent(window, new MouseEvent('pointerup', { clientX: 300, clientY: 404 }));
    await waitFor(() => expect(cards()).toBe(2));
  });

  it('wheel: the middle changes the chosen run', async () => {
    await open('b');
    fireEvent.pointerDown(screen.getByRole('button', { name: /^VCR-412, 14 Dec to 19 Dec/ }), { button: 0 });
    fireEvent.pointerUp(window);
    fireEvent.click(screen.getByRole('button', { name: 'One day longer' }));
    await waitFor(() => expect(evaluated().some((b) => JSON.stringify(b.campaigns) === '[{"grade":"BR150","days":3},{"grade":"VCR412","days":7}]')).toBe(true));
  });

  it('plant: another product from the day on show', async () => {
    await open('c');
    fireEvent.change(screen.getByRole('slider', { name: 'Day of the plan' }), { target: { value: '6' } });
    expect(await screen.findByRole('region', { name: 'The plant on 16 Dec' })).toBeTruthy();
    fireEvent.click(within(screen.getByRole('region', { name: 'Change the plan' })).getByRole('button', { name: /^BR150:/ }));
    await waitFor(() => expect(evaluated().some((b) => JSON.stringify(b.campaigns) === '[{"grade":"BR150","days":4},{"grade":"VCR412","days":2},{"grade":"BR150","days":4}]')).toBe(true));
  });

  it('says what a product would do before it is chosen, and undoes it', async () => {
    await open(1);
    const vcr = await screen.findByRole('button', { name: /VCR-412: 2 orders fewer on time/ });
    fireEvent.click(vcr);
    await waitFor(() => expect(evaluated().some((b) => JSON.stringify(b.campaigns) === '[{"grade":"VCR412","days":10}]')).toBe(true));
    const undo = screen.getByRole('button', { name: 'Undo' }) as HTMLButtonElement;
    await waitFor(() => expect(undo.disabled).toBe(false));
    expect(within(screen.getByRole('region', { name: 'Figures of the plan' })).getByText(/-2/)).toBeTruthy();
    fireEvent.click(undo);
    await waitFor(() => expect(undo.disabled).toBe(true));
  });

  it('design 3: chosen days can be given another product', async () => {
    await open(3);
    fireEvent.change(await screen.findByLabelText('Last day'), { target: { value: '1' } });
    fireEvent.click(await screen.findByRole('button', { name: /VCR-412: 2 orders fewer/ }));
    await waitFor(() => expect(evaluated().some((b) => JSON.stringify(b.campaigns) === '[{"grade":"VCR412","days":2},{"grade":"BR150","days":2},{"grade":"VCR412","days":6}]')).toBe(true));
  });

  it('never saves', async () => {
    await open(2);
    expect(screen.queryByRole('button', { name: /Save/ })).toBeNull();
    expect(sent['/api/v1/plans']).toBeUndefined();
  });
});
