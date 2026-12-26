'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  CalendarRange, CircleDollarSign, Database, FlaskConical, Gauge, Globe2, Loader2, Menu, Package, PanelLeftClose, PanelLeftOpen, TrendingUp, Workflow, X,
  type LucideIcon,
} from 'lucide-react';

import { usePlanActivity } from '@/features/optimize/PlanSession';
import { useCurrentPlan } from '@/features/plans/CurrentPlan';
import { useScenarioSolving } from '@/features/scenarios/ScenarioSession';
import { formatRounded } from '@/lib/format';

import { describeStatus, useDataStatus } from './dataStatus';

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

const NAV: { title: string; items: NavItem[] }[] = [
  {
    title: 'Decide',
    items: [
      { href: '/', label: 'Executive cockpit', icon: Gauge },
      { href: '/scenarios', label: 'Scenario studio', icon: FlaskConical },
      { href: '/decision-map', label: 'Decision map', icon: Workflow },
    ],
  },
  {
    title: 'Plan',
    items: [
      { href: '/orders', label: 'Orders and stock', icon: Package },
      { href: '/optimize', label: 'Production plan', icon: CalendarRange },
      { href: '/logistics', label: 'Logistics globe', icon: Globe2 },
    ],
  },
  {
    title: 'Forecast',
    items: [
      { href: '/forecast', label: 'Demand', icon: TrendingUp },
      { href: '/prices', label: 'Prices', icon: CircleDollarSign },
    ],
  },
  { title: 'Data', items: [{ href: '/planning-data', label: 'Planning data', icon: Database }] },
];

const COLLAPSED_KEY = 'ibp.sidebar.collapsed';
const DOT = { ok: 'bg-emerald-400', warn: 'bg-amber-400', off: 'bg-slate-500' };

function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(COLLAPSED_KEY) === '1';
  } catch {
    return false;              // storage blocked: start open
  }
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2.5 rounded-md" aria-label="IBP Platform, start page">
      <span className="rounded bg-white px-1.5 py-0.5 text-[13px] font-extrabold leading-5 tracking-tight text-ube-800">UBE</span>
      {!compact && <span className="text-[15px] font-semibold text-white">IBP Platform</span>}
    </Link>
  );
}

/** Work goes on while another page is open: a plan that is being made, or changes that are not saved. */
function Activity({ solving, unsaved = false, compact }: { solving: boolean; unsaved?: boolean; compact: boolean }) {
  if (!solving && !unsaved) return null;
  const text = solving ? 'Making a plan' : 'Changes not saved';
  return (
    <span role="status" title={text} className={compact ? 'absolute right-1.5 top-1.5' : 'ml-auto'}>
      {solving
        ? <Loader2 className="h-3.5 w-3.5 animate-spin text-ube-300" aria-hidden="true" />
        : <span className="block h-2 w-2 rounded-full bg-amber-400" />}
      <span className="sr-only">{text}</span>
    </span>
  );
}

function Navigation({ compact }: { compact: boolean }) {
  const pathname = usePathname();
  const plan = usePlanActivity();
  const scenarioSolving = useScenarioSolving();
  return (
    <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 py-2">
      {NAV.map((group) => (
        <div key={group.title} className="mb-4">
          <div className={compact ? 'mx-2 mb-2 border-t border-white/10' : 'px-3 pb-1 text-xs font-medium text-slate-400'}>
            {compact ? <span className="sr-only">{group.title}</span> : group.title}
          </div>
          {group.items.map(({ href, label, icon: Icon }) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                title={compact ? label : undefined}
                className={
                  'relative mb-0.5 flex h-10 items-center gap-3 rounded-lg text-sm transition-colors ' +
                  (compact ? 'justify-center ' : 'px-3 ') +
                  (active ? 'bg-white/10 font-semibold text-white' : 'text-slate-300 hover:bg-white/5 hover:text-white')
                }
              >
                {active && <span className="absolute inset-y-2 left-0 w-[3px] rounded-r bg-ube-300" aria-hidden="true" />}
                <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                <span className={compact ? 'sr-only' : undefined}>{label}</span>
                {href === '/optimize' && <Activity {...plan} compact={compact} />}
                {href === '/scenarios' && <Activity solving={scenarioSolving} compact={compact} />}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

/** Which plan the pages show, and where the planning data comes from. */
function Status({ compact }: { compact: boolean }) {
  const { status } = useDataStatus();
  const { current } = useCurrentPlan();
  const { tone, text } = describeStatus(status);
  if (compact) {
    return (
      <div role="status" title={text} className="flex h-12 items-center justify-center border-t border-white/10">
        <span className={`h-2 w-2 rounded-full ${DOT[tone]}`} />
        <span className="sr-only">{text}</span>
      </div>
    );
  }
  const kpis = current.status === 'ready' ? current.result.planning?.kpis : undefined;
  return (
    <div className="space-y-3 border-t border-white/10 px-6 py-4 text-xs">
      {(current.status === 'ready' || current.status === 'broken') && (
        <div>
          <div className="text-slate-400">Current plan</div>
          <div className="mt-0.5 truncate font-medium text-white" title={current.plan.name}>{current.plan.name}</div>
          {kpis && (
            <div className="mt-0.5 text-slate-300">
              {formatRounded(kpis.orders_on_time)} of {formatRounded(kpis.orders_in_horizon)} orders on time
            </div>
          )}
        </div>
      )}
      <div role="status" className="flex items-start gap-2 leading-4 text-slate-300">
        <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${DOT[tone]}`} />
        {text}
      </div>
    </div>
  );
}

/** The frame around every page: navigation on the left, the page beside it. */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLDivElement>(null);

  useEffect(() => setCollapsed(readCollapsed()), []);
  useEffect(() => setMenuOpen(false), [pathname]);
  useEffect(() => {
    if (!menuOpen) return;
    const button = menuButton.current;
    drawer.current?.focus();
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('keydown', close);
      button?.focus();
    };
  }, [menuOpen]);

  function toggle() {
    const next = !collapsed;
    setCollapsed(next);
    try {
      window.localStorage.setItem(COLLAPSED_KEY, next ? '1' : '0');
    } catch {
      // storage blocked: the choice lasts until the page is reloaded
    }
  }

  return (
    <div className="min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:shadow">
        Skip to the page
      </a>

      <aside className={`fixed inset-y-0 left-0 z-30 hidden flex-col bg-ube-800 transition-[width] duration-150 lg:flex print:hidden ${collapsed ? 'w-16' : 'w-60'}`}>
        <div className={`flex h-16 shrink-0 items-center ${collapsed ? 'justify-center' : 'justify-between pl-6 pr-3'}`}>
          <Brand compact={collapsed} />
          {!collapsed && (
            <button type="button" onClick={toggle} aria-label="Make the menu narrow" title="Make the menu narrow" className="rounded-md p-2 text-slate-400 hover:bg-white/10 hover:text-white">
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
        <Navigation compact={collapsed} />
        {collapsed && (
          <button type="button" onClick={toggle} aria-label="Widen the menu" title="Widen the menu" className="mx-auto mb-2 rounded-md p-2 text-slate-400 hover:bg-white/10 hover:text-white">
            <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
        <Status compact={collapsed} />
      </aside>

      <header className="sticky top-0 z-30 flex h-14 items-center justify-between bg-ube-800 px-4 lg:hidden print:hidden">
        <Brand />
        <button ref={menuButton} type="button" onClick={() => setMenuOpen(true)} aria-expanded={menuOpen} aria-label="Open the menu" className="rounded-md p-2 text-slate-200 hover:bg-white/10">
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>
      </header>
      {menuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setMenuOpen(false)} aria-hidden="true" />
          <div ref={drawer} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Menu" className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-ube-800 outline-none">
            <div className="flex h-14 shrink-0 items-center justify-between pl-6 pr-3">
              <Brand />
              <button type="button" onClick={() => setMenuOpen(false)} aria-label="Close the menu" className="rounded-md p-2 text-slate-300 hover:bg-white/10 hover:text-white">
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <Navigation compact={false} />
            <Status compact={false} />
          </div>
        </div>
      )}

      <main id="main" className={`transition-[padding] duration-150 print:pl-0 ${collapsed ? 'lg:pl-16' : 'lg:pl-60'}`}>{children}</main>
    </div>
  );
}
