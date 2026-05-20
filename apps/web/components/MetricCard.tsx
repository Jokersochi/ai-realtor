export function MetricCard({ label, value, hint }: { label: string; value: number | string; hint?: string }) {
  return (
    <div className="card">
      <div className="label">{label}</div>
      <div className="kpi mt-2">{value}</div>
      {hint ? <div className="mt-2 text-xs leading-5 text-muted">{hint}</div> : null}
    </div>
  );
}
