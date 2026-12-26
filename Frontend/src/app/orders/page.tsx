'use client';

import Link from 'next/link';

import { PageShell } from '@/components/PageShell';
import { CoverageTiles } from '@/features/coverage/components/CoverageTiles';
import { DemandByMonth } from '@/features/coverage/components/DemandByMonth';
import { GroupCoverage } from '@/features/coverage/components/GroupCoverage';
import { ProduceFirst } from '@/features/coverage/components/ProduceFirst';
import { useCoverage } from '@/features/coverage/useCoverage';
import { formatDay } from '@/lib/format';

export default function OrdersPage() {
  const { data, error } = useCoverage();
  const snapshot = data?.coverage.snapshot_date;

  return (
    <PageShell
      title="Orders and stock"
      description={snapshot
        ? `Open orders against the stock of ${formatDay(snapshot)}, before any new production.`
        : 'Open orders against stock, before any new production.'}
      actions={<Link href="/optimize" className="btn btn-primary">Plan production</Link>}
      usesPlanningData
    >
      {error && <p role="alert" className="card px-5 py-4 text-sm text-rose-700">The orders could not be loaded: {error}</p>}
      {!data && !error && <p className="card px-5 py-4 text-sm text-slate-600">Loading orders and stock</p>}
      {data && (
        <div className="space-y-5">
          <CoverageTiles coverage={data.coverage} />
          {data.coverage.warnings.length > 0 && (
            <ul className="space-y-1 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
              {data.coverage.warnings.map((warning) => <li key={warning}>{warning}</li>)}
            </ul>
          )}
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
            <ProduceFirst coverage={data.coverage} groups={data.groups} />
            <DemandByMonth demand={data.demand} />
          </div>
          <GroupCoverage coverage={data.coverage} groups={data.groups} />
        </div>
      )}
    </PageShell>
  );
}
