import { Button } from '@/components/ui/button'

export function AddWorkOrderPartForm({
  onOpenCreate,
}: {
  workOrderId?: string
  onOpenCreate?: () => void
}) {
  return (
    <div className="rounded-2xl border border-dashed bg-white p-4 text-sm text-muted-foreground">
      <div className="flex items-center justify-between gap-3">
        <p>La creación rápida de materiales se gestiona desde el drawer contextual en Hito 1.1.</p>
        {onOpenCreate ? (
          <Button type="button" onClick={onOpenCreate}>
            Nuevo material
          </Button>
        ) : null}
      </div>
    </div>
  )
}
