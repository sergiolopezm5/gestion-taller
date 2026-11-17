import { useChangeWorkOrderStatus } from '@/features/workOrders/hooks/use-work-order-lifecycle'
import type { WorkSlot } from '@/features/planning/model/types'
import {
  useCompleteWorkSlot,
  usePauseWorkSlot,
  useStartWorkSlot,
} from '@/features/workflow/hooks/use-shop-day'
import { getErrorMessage } from '@/shared/api/http-client'
import { useAppAlert } from '@/shared/ui/use-app-alert'

/**
 * Iniciar / pausar / terminar un slot. Al terminar el último trabajo de la OT
 * propone pasarla a "Lista para entregar".
 */
export function useSlotExecution() {
  const { alert, confirm } = useAppAlert()
  const start = useStartWorkSlot()
  const pause = usePauseWorkSlot()
  const complete = useCompleteWorkSlot()
  const changeStatus = useChangeWorkOrderStatus()

  async function guard(title: string, action: () => Promise<unknown>) {
    try {
      return await action()
    } catch (error) {
      await alert({ tone: 'danger', title, description: getErrorMessage(error) })
      return null
    }
  }

  return {
    isPending: start.isPending || pause.isPending || complete.isPending,
    start: (slot: Pick<WorkSlot, 'id'>) => guard('No se pudo iniciar', () => start.mutateAsync(slot.id)),
    pause: (slot: Pick<WorkSlot, 'id'>) => guard('No se pudo pausar', () => pause.mutateAsync(slot.id)),
    complete: async (slot: Pick<WorkSlot, 'id' | 'workOrder'>) => {
      const result = await guard('No se pudo terminar', () => complete.mutateAsync(slot.id))
      if (!result || !(result as { isLastPending?: boolean }).isLastPending || !slot.workOrder) return result
      if (slot.workOrder.status === 'DONE' || slot.workOrder.status === 'DELIVERED') return result
      const accepted = await confirm({
        tone: 'success',
        title: 'Último trabajo terminado',
        description: `¿Marcar la orden ${slot.workOrder.internalNumber} como "Lista para entregar"?`,
        confirmAction: { label: 'Sí, lista para entregar' },
        cancelAction: { label: 'Todavía no' },
      })
      if (accepted) {
        await guard('No se pudo cambiar el estado', () =>
          changeStatus.mutateAsync({ id: slot.workOrder!.id, payload: { status: 'DONE', reason: 'Trabajos terminados' } }),
        )
      }
      return result
    },
  }
}
