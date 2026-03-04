export function LowStockSummary({
  count,
  totalUnitsBelow,
}: {
  count: number
  totalUnitsBelow: number
}) {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <div className="rounded-xl border bg-amber-50 p-4">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-700">Productos en alerta</p>
        <p className="mt-2 text-3xl font-semibold text-amber-950">{count}</p>
      </div>
      <div className="rounded-xl border bg-slate-50 p-4">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-600">Gap acumulado aprox.</p>
        <p className="mt-2 text-3xl font-semibold text-slate-950">{totalUnitsBelow}</p>
      </div>
    </div>
  )
}
