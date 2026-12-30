// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SAMPLE_PLAN } from '../samplePlan';
import { useOptimizePlan } from '../useOptimizePlan';
import { ProductionGantt } from './ProductionGantt';
import { DayByDayTable } from './DayByDayTable';

const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);

afterEach(() => {
  cleanup();
  fetchMock.mockReset();
});

describe('product split in the Gantt', () => {
  it('merges consecutive grades per lane while keeping daily tooltip targets', () => {
    fetchMock.mockResolvedValue(new Response('[]'));
    const { result } = renderHook(() => useOptimizePlan());
    const days = SAMPLE_PLAN.days.slice(0, 3).map((day, i) => ({
      ...day, chg: i === 0, parts: [{ grade: 'BR150', tons: 100 + i }],
      reactors: [{ id: 'RX1', status: i === 1 ? 'clean' as const : 'prod' as const,
        parts: [{ grade: 'BR150', tons: 100 + i }] }],
    }));
    const view = { ...SAMPLE_PLAN, days };
    const showTip = vi.fn();
    render(<ProductionGantt plan={{ ...result.current, showTip }} data={view} view={view} />);
    const plant = screen.getByText('Plant').nextElementSibling!;
    expect(plant.textContent).toContain('303 t');
    expect(plant.nextElementSibling?.textContent).toBe('RX1');
    fireEvent.mouseMove(plant.querySelectorAll('.opt-run-day')[1]);
    expect(showTip).toHaveBeenCalledWith(expect.anything(), days[1], undefined);
    const firstRxBlock = screen.getByText('RX1').nextElementSibling!;
    expect(firstRxBlock.querySelector('small')?.textContent).toBe('1 day');
    expect(firstRxBlock.nextElementSibling?.textContent).toBe('Cleaning');
    expect(firstRxBlock.nextElementSibling?.nextElementSibling?.textContent).toContain('BR150');
  });

  it('shows Plant tonnage and Reactor duration across a run and a split changeover', () => {
    fetchMock.mockResolvedValue(new Response('[]'));
    const { result } = renderHook(() => useOptimizePlan());
    const days = SAMPLE_PLAN.days.slice(0, 3).map((day, i) => {
      const parts = i < 2
        ? [{ grade: 'BR150', tons: 100 }]
        : [{ grade: 'BR150', tons: 30 }, { grade: 'BR150L', tons: 70 }];
      return { ...day, chg: i === 2, parts, reactors: [{ id: 'RX1', status: 'prod' as const, parts }] };
    });
    const view = { ...SAMPLE_PLAN, days };
    render(<ProductionGantt plan={result.current} data={view} view={view} />);
    const plantRun = screen.getByText('Plant').nextElementSibling!;
    const reactorRun = screen.getByText('RX1').nextElementSibling!;
    const labels = (block: Element | null) => Array.from(block?.querySelectorAll('small') ?? [], (label) => label.textContent);
    expect(labels(plantRun)).toEqual(['200 t']);
    expect(labels(plantRun.nextElementSibling)).toEqual(['30 t', '70 t']);
    expect(labels(reactorRun)).toEqual(['2 days']);
    expect(labels(reactorRun.nextElementSibling)).toEqual(['1 day']);
  });

  it('keeps the changeover and its ceiling visible with incoming-only production', async () => {
    const view = {
      ...SAMPLE_PLAN, mode: 'cspat',
      days: [{ ...SAMPLE_PLAN.days[0], main_grade: 'VCR617', chg: true, cap: 190,
        parts: [{ grade: 'VCR617', tons: 190 }] }],
    };
    fetchMock.mockImplementation(async (url: string) =>
      new Response(JSON.stringify(url.includes('/product-demand-grid') ? [] : view)));
    const { result } = renderHook(() => useOptimizePlan());
    await act(() => result.current.run());
    const props = { plan: result.current, view: result.current.view! };
    render(<><ProductionGantt {...props} data={result.current.data!} /><DayByDayTable {...props} /></>);
    expect(screen.getByRole('cell', { name: /VCR-617 190 ≤ total 190/i, hidden: true })).toBeTruthy();
    expect(screen.getByText('Changeover', { selector: '.opt-chip' })).toBeTruthy();
    expect(document.querySelector('.opt-gblk.half')).toBeNull();
  });

  it('shows the toggle when the plan carries per-product output and splits the blocks', async () => {
    const mix = [{ material_no: '990501', tons: 140 }, { material_no: '990502', tons: 60 }];
    const withProducts = {
      ...SAMPLE_PLAN, mode: 'cspat',
      days: SAMPLE_PLAN.days.map((d, i) => (i < 2
        ? { ...d, products: i === 0 ? mix : [...mix].reverse() }
        : d)),
    };
    fetchMock.mockImplementation(async (url: string) =>
      new Response(JSON.stringify(url.includes('/product-demand-grid') ? [] : withProducts)));
    const { result } = renderHook(() => useOptimizePlan());
    await act(() => result.current.run());
    await waitFor(() => expect(result.current.phase).toBe('ok'));
    render(<ProductionGantt plan={result.current} data={result.current.data!} view={result.current.view!} />);
    const toggle = screen.getByRole('checkbox', { name: /product split/i }) as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    expect(document.querySelectorAll('.opt-prodstrip')).toHaveLength(0);
    fireEvent.click(toggle);
    expect(toggle.checked).toBe(true);
    const strips = document.querySelectorAll('.opt-prodstrip');
    expect(strips).toHaveLength(2);
    const colors = (strip: Element) => Array.from(strip.querySelectorAll('span'), s => s.style.backgroundColor);
    const first = colors(strips[0]);
    expect(first[0]).toBeTruthy();
    expect(first[0]).not.toBe(first[1]);
    expect(colors(strips[1])).toEqual([...first].reverse());
    fireEvent.click(toggle);
    expect(document.querySelectorAll('.opt-prodstrip')).toHaveLength(0);
  });

  it('hides the toggle when the plan has no per-product output', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      new Response(JSON.stringify(url.includes('/product-demand-grid') ? [] : { ...SAMPLE_PLAN, mode: 'cspat' })));
    const { result } = renderHook(() => useOptimizePlan());
    await act(() => result.current.run());
    await waitFor(() => expect(result.current.phase).toBe('ok'));
    render(<ProductionGantt plan={result.current} data={result.current.data!} view={result.current.view!} />);
    expect(screen.queryByRole('checkbox', { name: /product split/i })).toBeNull();
    expect(document.querySelectorAll('.opt-prodstrip')).toHaveLength(0);
  });
});
