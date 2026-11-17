export function KpiCard({ label, value }: { label: string; value: number }) {
  return (
    <article className="rounded-surface border bg-card p-3 shadow-card">
      <p className="text-[13px] text-muted-foreground">{label}</p>
      <p className="text-2xl font-semibold">{value}</p>
    </article>
  )
}
