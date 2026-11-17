import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { isSuperAdmin } from '@/features/auth/lib/permissions'
import { useAuth } from '@/features/auth/model/auth-store'
import { getWorkOrderDeletionImpactRequest } from '@/features/maintenance/api/maintenance-api'
import { ForceDeleteWorkOrderDialog } from '@/features/maintenance/components/force-delete-work-order-dialog'
import type { WorkOrderDeletionImpact } from '@/features/maintenance/model/types'
import { deleteWorkOrderRequest } from '@/features/workOrders/api/work-orders-api'
import { ApiError, getErrorMessage } from '@/shared/api/http-client'
import { queryKeys } from '@/shared/api/query-keys'
import { useAppAlert } from '@/shared/ui/use-app-alert'

/** Lo que puede cambiar al borrar una OT (y, si se fuerza, sus documentos). */
const AFFECTED_QUERY_PREFIXES = [
  'work-orders',
  'workflow-board',
  'documents-work-orders',
  'appointments',
  'work-slots',
  'agenda',
  'capacity',
  'shop-day',
  'inventory',
  'inventory-movements',
  'purchase-requests',
  'purchase-orders',
  'goods-receipts',
  'supplier-invoices',
  'supplier-returns',
  'supplier-rectification-invoices',
  'dashboard',
]

type DeletableWorkOrder = { id: string; internalNumber: string }

/**
 * Borrar una OT. Si quien borra es superadministrador y la orden está
 * protegida (facturada o con documentos de compra), abre el borrado forzado;
 * si no, confirmación y borrado normal.
 */
export function useWorkOrderDeletion({ onDeleted }: { onDeleted?: () => void } = {}) {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const { alert, confirm } = useAppAlert()
  const superAdmin = isSuperAdmin(user?.role)
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [forceImpact, setForceImpact] = useState<WorkOrderDeletionImpact | null>(null)

  async function finish(workOrderId: string) {
    queryClient.removeQueries({ queryKey: queryKeys.workOrderDetail(workOrderId) })
    // Primero salir de la orden borrada; luego refrescar lo que quede en pantalla.
    onDeleted?.()
    await Promise.all(
      AFFECTED_QUERY_PREFIXES.map((prefix) => queryClient.invalidateQueries({ queryKey: [prefix] })),
    )
  }

  async function requestDelete(workOrder: DeletableWorkOrder) {
    setPendingId(workOrder.id)
    try {
      if (superAdmin) {
        const impact = await queryClient.fetchQuery({
          queryKey: queryKeys.workOrderDeletionImpact(workOrder.id),
          queryFn: () => getWorkOrderDeletionImpactRequest(workOrder.id),
          staleTime: 0,
        })
        if (impact.invoiced || impact.documents.length > 0) {
          setForceImpact(impact)
          return
        }
      }

      const accepted = await confirm({
        tone: 'danger',
        title: `Eliminar orden #${workOrder.internalNumber}`,
        description:
          'Esta acción es definitiva. Se eliminarán sus servicios, tiempos, materiales e inspecciones. No se puede deshacer.',
        confirmAction: { label: 'Eliminar orden', variant: 'destructive' },
      })
      if (!accepted) return
      await deleteWorkOrderRequest(workOrder.id)
      await finish(workOrder.id)
    } catch (error) {
      const blocked = error instanceof ApiError && error.status === 409
      await alert({
        tone: 'danger',
        title: 'No se pudo eliminar la orden',
        description:
          blocked && !superAdmin
            ? `${getErrorMessage(error)}. Solo un superadministrador puede forzar su eliminación.`
            : getErrorMessage(error),
      })
    } finally {
      setPendingId(null)
    }
  }

  const dialog = (
    <ForceDeleteWorkOrderDialog
      impact={forceImpact}
      onOpenChange={(open) => {
        if (!open) setForceImpact(null)
      }}
      onDeleted={async () => {
        const workOrderId = forceImpact?.id
        setForceImpact(null)
        if (workOrderId) await finish(workOrderId)
      }}
    />
  )

  return { requestDelete, pendingId, dialog }
}
