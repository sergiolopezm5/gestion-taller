import { Button } from '@/components/ui/button'

export function InventoryDashboardHeader({
  title,
  description,
  canWrite,
  createLabel = 'Nuevo producto',
  showCreateAction = true,
  onOpenCreateMaterial,
}: {
  title: string
  description: string
  canWrite: boolean
  createLabel?: string
  showCreateAction?: boolean
  onOpenCreateMaterial: () => void
}) {
  return (
    <header className="flex flex-col gap-4 rounded-2xl border bg-card p-5 md:flex-row md:items-end md:justify-between">
      <div className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">ALFA 2.0</p>
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">{description}</p>
      </div>

      {canWrite && showCreateAction ? (
        <Button onClick={onOpenCreateMaterial}>{createLabel}</Button>
      ) : null}
    </header>
  )
}
