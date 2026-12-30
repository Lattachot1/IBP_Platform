import { CsvImportPanel } from './CsvImportPanel';
import { ProductMaster } from './ProductMaster';
import type { PlanningWorkflow } from '../types';
import { useCsvImport, usePlanningViews, type ProductMasterState } from '../usePlanningData';

export function PlanningSettings({ data, master, reload }: {
  data: PlanningWorkflow;
  master: ProductMasterState;
  reload: () => Promise<void>;
}) {
  const views = usePlanningViews(true);
  const imports = useCsvImport(() => {
    void Promise.all([views.refresh(), reload()]);
  });
  const registeredCodes = new Map(data.products.map(p => [p.material_no, p.codes]));
  const products = master.products.flatMap(p => {
    const codes = registeredCodes.get(p.material_no);
    return codes ? [{ ...p, codes }] : [];
  });

  return (
    <section aria-label="Planning Settings" className="space-y-5">
      <ProductMaster connected pipelineOrders={!!data.source_updated_at}
        master={{
          ...master,
          products,
          refresh: async () => { await Promise.all([master.refresh(), views.refresh(), reload()]); },
        }}
        views={{
          ...views,
          orders: data.orders,
          saveSalesOrder: async (...args) => {
            const failure = await views.saveSalesOrder(...args);
            if (!failure) await reload();
            return failure;
          },
        }} />
      <CsvImportPanel imp={imports} />
    </section>
  );
}
