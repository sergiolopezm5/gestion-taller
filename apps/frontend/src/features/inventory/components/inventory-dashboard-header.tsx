import { Button } from '@/components/ui/button'
import { PageToolbar } from '@/shared/ui/page-toolbar'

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
    <PageToolbar
      aria-label={`Acciones de ${title}`}
      className="-mx-3 -mt-3 hidden md:flex lg:-mx-4 lg:-mt-4"
      actions={
        canWrite && showCreateAction ? (
          <Button onClick={onOpenCreateMaterial}>{createLabel}</Button>
        ) : undefined
      }
    >
      <span className="sr-only">{description}</span>
    </PageToolbar>
  )
}
