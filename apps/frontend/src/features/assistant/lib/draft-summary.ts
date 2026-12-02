import { readJobs, resolvedNumber } from '@/features/assistant/lib/draft-edits'
import { actionTypeLabel, resolvedText } from '@/features/assistant/lib/draft-rules'
import type { AssistantDraft, DraftAction, DraftStatus } from '@/features/assistant/model/types'
import { formatDecimal, formatMinutes } from '@/shared/lib/format'

/** Resumen corto de una acción para la lista de la bandeja. */
export function actionSummary(action: DraftAction): string {
  const label = actionTypeLabel(action.type)
  switch (action.type) {
    case 'ADD_LABOR': {
      const minutes = resolvedNumber(action, 'minutes')
      const job = resolvedText(action, 'serviceName') ?? resolvedText(action, 'newServiceName')
      return [label, minutes ? formatMinutes(minutes) : null, job].filter(Boolean).join(' · ')
    }
    case 'ADD_MATERIAL': {
      const quantity = resolvedNumber(action, 'quantity')
      const unit = resolvedText(action, 'unit')
      const material = resolvedText(action, 'materialLabel') ?? resolvedText(action, 'placeholderLabel')
      const amount = quantity === null ? null : `${formatDecimal(quantity, 3)}${unit ? ` ${unit}` : ''}`
      return [label, amount, material].filter(Boolean).join(' · ')
    }
    case 'CREATE_WORK_ORDER': {
      const jobs = readJobs(action).length
      return [label, resolvedText(action, 'vehicleLabel'), jobs ? `${jobs} ${jobs === 1 ? 'trabajo' : 'trabajos'}` : null]
        .filter(Boolean)
        .join(' · ')
    }
    default:
      return [label, resolvedText(action, 'workOrderLabel')].filter(Boolean).join(' · ')
  }
}

export function draftSummaries(draft: Pick<AssistantDraft, 'actions'>): string[] {
  return draft.actions.map(actionSummary)
}

const DRAFT_STATUS_LABELS: Record<string, string> = {
  OPEN: 'Sin enviar',
  PENDING_APPROVAL: 'Pendiente de aprobación',
  APPLIED: 'Aplicado',
  REJECTED: 'Rechazado',
  DISCARDED: 'Descartado',
}

export function draftStatusLabel(status: DraftStatus): string {
  return DRAFT_STATUS_LABELS[status] ?? 'Pendiente'
}

export type StatusTone = 'success' | 'warning' | 'destructive' | 'muted'

export function draftStatusTone(status: DraftStatus): StatusTone {
  if (status === 'APPLIED') return 'success'
  if (status === 'PENDING_APPROVAL') return 'warning'
  if (status === 'REJECTED') return 'destructive'
  return 'muted'
}

export const STATUS_FILTERS: ReadonlyArray<{ value: DraftStatus | 'ALL'; label: string }> = [
  { value: 'ALL', label: 'Todos' },
  { value: 'OPEN', label: 'Sin enviar' },
  { value: 'PENDING_APPROVAL', label: 'Pendientes' },
  { value: 'APPLIED', label: 'Aplicados' },
  { value: 'REJECTED', label: 'Rechazados' },
  { value: 'DISCARDED', label: 'Descartados' },
]

const ROLE_LABELS: Record<string, string> = {
  SUPERADMIN: 'Superadmin',
  ADMIN: 'Administrador',
  RECEPTIONIST: 'Recepción',
  ADMINISTRATION: 'Administración',
  MECHANIC: 'Mecánico',
}

export function authorRoleLabel(role: string): string {
  return ROLE_LABELS[role] ?? role
}

/** ¿Hay algo en el borrador que un administrador pueda aprobar? */
export function canApprove(draft: Pick<AssistantDraft, 'status' | 'actions'>): boolean {
  if (draft.status !== 'PENDING_APPROVAL') return false
  if (draft.actions.some((action) => action.status === 'NEEDS_INPUT')) return false
  return draft.actions.some((action) => action.status === 'PENDING_APPROVAL' || action.status === 'FAILED')
}
