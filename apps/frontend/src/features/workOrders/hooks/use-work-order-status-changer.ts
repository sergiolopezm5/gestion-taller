import { useAuth } from '@/features/auth/model/auth-store'
import { isAdminLike } from '@/features/auth/lib/permissions'
import { useChangeWorkOrderStatus } from '@/features/workOrders/hooks/use-work-order-lifecycle'
import {
  WORK_ORDER_STATUS_LABELS,
  WORK_ORDER_TRANSITIONS,
} from '@/features/workOrders/model/status'
import type { WorkOrderStatus } from '@/features/workOrders/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import { useAppAlert } from '@/shared/ui/use-app-alert'

/** Estados que conviene explicar con un motivo (se pide, pero es opcional). */
const ASK_REASON: WorkOrderStatus[] = ['WAITING_PARTS', 'PENDING_APPROVAL', 'CANCELLED']

const REASON_PLACEHOLDER: Partial<Record<WorkOrderStatus, string>> = {
  WAITING_PARTS: 'Ej.: falta la bomba de agua, llega el jueves',
  PENDING_APPROVAL: 'Ej.: presupuesto enviado por WhatsApp',
  CANCELLED: 'Ej.: el cliente no acepta el presupuesto',
}

/**
 * Lógica compartida para cambiar el estado de una OT con confirmación y motivo.
 * Devuelve `true` si el cambio se aplicó.
 */
export function useWorkOrderStatusChanger() {
  const { user } = useAuth()
  const { prompt, confirm, alert } = useAppAlert()
  const mutation = useChangeWorkOrderStatus()
  const canForce = isAdminLike(user?.role)

  async function change(
    workOrderId: string,
    from: WorkOrderStatus,
    to: WorkOrderStatus,
    options: { source?: 'MANUAL' | 'BOARD' } = {},
  ): Promise<boolean> {
    if (from === to) return false
    const allowed = WORK_ORDER_TRANSITIONS[from].includes(to)
    let force = false
    if (!allowed) {
      if (!canForce) {
        await alert({
          tone: 'warning',
          title: 'Cambio no permitido',
          description: `Una orden "${WORK_ORDER_STATUS_LABELS[from]}" no puede pasar directamente a "${WORK_ORDER_STATUS_LABELS[to]}". Pide a un administrador que lo haga si es necesario.`,
        })
        return false
      }
      const accepted = await confirm({
        tone: 'warning',
        title: 'Cambio fuera del flujo habitual',
        description: `Vas a pasar la orden de "${WORK_ORDER_STATUS_LABELS[from]}" a "${WORK_ORDER_STATUS_LABELS[to]}". ¿Continuar?`,
        confirmAction: { label: 'Cambiar igualmente' },
      })
      if (!accepted) return false
      force = true
    }

    let reason: string | undefined
    if (ASK_REASON.includes(to)) {
      const value = await prompt({
        tone: to === 'CANCELLED' ? 'danger' : 'info',
        title: `Pasar a "${WORK_ORDER_STATUS_LABELS[to]}"`,
        description: 'Añade un motivo para el historial (opcional).',
        input: { label: 'Motivo', placeholder: REASON_PLACEHOLDER[to] },
        confirmAction: { label: 'Cambiar estado' },
      })
      if (value === null) return false
      reason = value.trim() || undefined
    }

    try {
      await mutation.mutateAsync({
        id: workOrderId,
        payload: {
          status: to,
          expectedFromStatus: from,
          reason,
          force: force || undefined,
          source: options.source,
        },
      })
      return true
    } catch (error) {
      await alert({
        tone: 'danger',
        title: 'No se pudo cambiar el estado',
        description: getErrorMessage(error),
      })
      return false
    }
  }

  return { change, canForce, isPending: mutation.isPending }
}

