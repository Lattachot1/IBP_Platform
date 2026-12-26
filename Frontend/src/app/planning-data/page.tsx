'use client';

import { PageShell } from '@/components/PageShell';
import { useDataStatus } from '@/components/dataStatus';
import { ClientFilesCard } from '@/features/planning-data/components/ClientFilesCard';
import { CsvImportPanel } from '@/features/planning-data/components/CsvImportPanel';
import { ProductMaster } from '@/features/planning-data/components/ProductMaster';
import { useClientFiles, useCsvImport, usePlanningViews, useProductMaster } from '@/features/planning-data/usePlanningData';
import { useCurrentPlan } from '@/features/plans/CurrentPlan';

export default function PlanningDataPage() {
  const { refresh: refreshStatus } = useDataStatus();
  const { reload: reloadPlan } = useCurrentPlan();
  const master = useProductMaster();
  const views = usePlanningViews();
  const imports = useCsvImport(() => {
    void views.refresh();
    void reloadPlan();
  });
  const clientFiles = useClientFiles(() => {
    void master.refresh();
    void views.refresh();
    refreshStatus();
    void reloadPlan();
  });

  return (
    <PageShell
      title="Planning data"
      description="The products, stock, lots in QC, sales orders and monthly forecast that the production plan is made from."
      actions={<a href="#import-csv" className="btn">Import a CSV file</a>}
      usesPlanningData
    >
      <div className="space-y-5">
        <ClientFilesCard state={clientFiles} />
        {/* One table per product: master data and its planning inputs together */}
        <ProductMaster master={master} views={views} />
        <div id="import-csv" className="scroll-mt-4">
          <CsvImportPanel imp={imports} />
        </div>
      </div>
    </PageShell>
  );
}
