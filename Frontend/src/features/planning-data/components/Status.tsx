const STATUS: Record<string, { label: string; style: string }> = {
  in_qc: { label: 'In QC', style: 'bg-amber-50 text-amber-800' },
  released: { label: 'Released', style: 'bg-emerald-50 text-emerald-800' },
  rejected: { label: 'Rejected', style: 'bg-rose-50 text-rose-800' },
  open: { label: 'Open', style: 'bg-ube-50 text-ube-700' },
  closed: { label: 'Closed', style: 'bg-slate-100 text-slate-700' },
  cancelled: { label: 'Cancelled', style: 'bg-slate-100 text-slate-700 line-through' },
};

/** The status of a QC lot or a sales order. */
export function Status({ value }: { value: string }) {
  const { label, style } = STATUS[value] ?? { label: value, style: 'bg-slate-100 text-slate-700' };
  return <span className={`chip ${style}`}>{label}</span>;
}
