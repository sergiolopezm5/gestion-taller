import { formatDayShortName, formatZonedWhen, readAppointment, readSlot, readSlotDayOnly } from '@/features/assistant/lib/appointment-edits'
import { appliedWorkOrderId, resolvedText } from '@/features/assistant/lib/draft-rules'
import type { AssistantDraft, DraftAction } from '@/features/assistant/model/types'
import type { ToastOptions } from '@/shared/ui/toast-context'

const PENDING_APPROVAL_TEXT = 'Enviado al administrador para aprobar'

/** «7958 BDD · Seat Leon» → «7958 BDD»; la matrícula temporal si el vehículo no está dado de alta. */
function plateOf(action: DraftAction): string | null {
  const label = resolvedText(action, 'vehicleLabel')
  if (label) return label.split(' · ')[0] ?? label
  const plate = resolvedText(action, 'vehiclePlateText')
  if (!plate) return null
  const brandModel = [resolvedText(action, 'vehicleBrandText'), resolvedText(action, 'vehicleModelText')]
    .filter(Boolean)
    .join(' ')
  return brandModel ? `${plate} · ${brandModel}` : plate
}

function oneActionSummary(action: DraftAction, timeZone: string | null | undefined): Pick<ToastOptions, 'title' | 'action'> {
  switch (action.type) {
    case 'CREATE_APPOINTMENT': {
      const slot = readSlot(action)
      const plate = plateOf(action)
      const day = slot?.scheduledDate ?? readSlotDayOnly(action)
      const link = { label: 'Ver', to: '/schedule' }
      if (day) return { title: ['Cita creada para el ' + formatDayShortName(day) + ' (sin hora)', plate].filter(Boolean).join(' · '), action: link }
      const when = slot?.startAt ? formatZonedWhen(slot.startAt, timeZone, true) : null
      const detail = [when, plate].filter(Boolean).join(' · ')
      return { title: detail ? `Cita creada: ${detail}` : 'Cita creada', action: link }
    }
    case 'CREATE_WORK_ORDER': {
      const id = appliedWorkOrderId(action)
      return { title: 'Orden de trabajo creada', ...(id ? { action: { label: 'Ver', to: `/work-orders/${id}` } } : {}) }
    }
    case 'CLOCK_START': {
      const target = resolvedText(action, 'workOrderLabel')
      return { title: target ? `Fichaje iniciado en ${target}` : 'Fichaje iniciado' }
    }
    case 'CLOCK_STOP': {
      const target = resolvedText(action, 'workOrderLabel')
      return { title: target ? `Fichaje parado en ${target}` : 'Fichaje parado' }
    }
    case 'ADD_LABOR':
      return { title: 'Mano de obra añadida' }
    case 'ADD_MATERIAL':
      return { title: 'Material añadido' }
    case 'RESCHEDULE_APPOINTMENT': {
      const slot = readSlot(action)
      const day = slot?.scheduledDate ?? readSlotDayOnly(action)
      const moved = day
        ? `Cita movida al ${formatDayShortName(day)} (sin hora)`
        : slot?.startAt
          ? `Cita movida a ${formatZonedWhen(slot.startAt, timeZone, true)}`
          : 'Cita movida'
      return { title: moved, action: { label: 'Ver', to: '/schedule' } }
    }
    case 'SET_APPOINTMENT_STATUS': {
      const status = action.resolved?.newStatus
      const title = status === 'CANCELLED' ? 'Cita anulada' : status === 'NO_SHOW' ? 'Cita marcada como «no se presentó»' : 'Cita reactivada'
      return { title, action: { label: 'Ver', to: '/schedule' } }
    }
    case 'ADD_APPOINTMENT_JOBS': {
      const appointment = readAppointment(action)
      return { title: appointment?.plate ? `Trabajos añadidos a la cita de ${appointment.plate}` : 'Trabajos añadidos a la cita', action: { label: 'Ver', to: '/schedule' } }
    }
    case 'ASSIGN_APPOINTMENT_MECHANIC':
      return { title: 'Mecánico asignado a la cita', action: { label: 'Ver', to: '/schedule' } }
    default:
      return { title: 'Acción aplicada' }
  }
}

/**
 * Aviso para un borrador que acaba de confirmarse o aprobarse: verde con lo que se hizo, o
 * informativo si queda pendiente de aprobación. `null` si el borrador sigue abierto (algo falló).
 */
export function appliedToast(draft: AssistantDraft, timeZone: string | null | undefined): ToastOptions | null {
  const applied = draft.actions.filter((action) => action.status === 'APPLIED')
  if (draft.status === 'PENDING_APPROVAL') {
    const prefix = applied.length > 0 ? `${applied.length === 1 ? '1 acción aplicada' : `${applied.length} acciones aplicadas`}. ` : ''
    return { title: `${prefix}${PENDING_APPROVAL_TEXT}`, tone: 'info' }
  }
  if (draft.status !== 'APPLIED') return null
  if (applied.length === 0) return { title: 'Orden aplicada', tone: 'success' }
  if (applied.length > 1) return { title: `${applied.length} acciones aplicadas`, tone: 'success' }
  return { ...oneActionSummary(applied[0], timeZone), tone: 'success' }
}
