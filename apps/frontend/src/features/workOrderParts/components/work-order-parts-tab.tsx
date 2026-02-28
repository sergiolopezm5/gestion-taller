import { MaterialsTab } from '@/features/workOrderParts/components/materials-tab'
import type { WorkOrderPart } from '@/features/workOrderParts/model/types'

export function WorkOrderPartsTab({
  workOrderId,
  onCreatePart,
  onEditPart,
}: {
  workOrderId: string
  onCreatePart?: () => void
  onEditPart?: (part: WorkOrderPart) => void
}) {
  return (
    <MaterialsTab
      workOrderId={workOrderId}
      onCreatePart={onCreatePart ?? (() => {})}
      onEditPart={onEditPart ?? (() => {})}
    />
  )
}
