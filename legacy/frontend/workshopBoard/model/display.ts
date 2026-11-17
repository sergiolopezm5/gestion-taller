import type {
  StagingKitStatus,
  WorkshopExecutionStatus,
  WorkshopLabor,
  WorkshopPriority,
} from '@/features/workshopBoard/model/types'

export const EXECUTION_LABELS: Record<WorkshopExecutionStatus, string> = {
  PENDING: 'Pendiente',
  IN_PROGRESS: 'En curso',
  PAUSED: 'Pausado',
  BLOCKED: 'Bloqueado',
  DONE: 'Finalizado',
  CANCELLED: 'Cancelado',
}

export const KIT_LABELS: Record<StagingKitStatus, string> = {
  PENDING: 'Kit pendiente',
  PARTIAL: 'Kit parcial',
  READY: 'Kit listo',
}

export const PRIORITY_LABELS: Record<WorkshopPriority, string> = {
  LOW: 'Baja',
  NORMAL: 'Normal',
  HIGH: 'Alta',
  URGENT: 'Urgente',
}

export function mechanicName(mechanic: { displayName: string | null; email: string }) {
  return mechanic.displayName?.trim() || mechanic.email
}

export function vehicleName(labor: WorkshopLabor) {
  const value = [labor.workOrder.vehicle?.brand, labor.workOrder.vehicle?.model]
    .filter(Boolean)
    .join(' ')
  return value || 'Vehículo sin identificar'
}

export function formatDuration(minutes: number | null) {
  if (!minutes) return 'Sin estimación'
  const hours = Math.floor(minutes / 60)
  const remainder = minutes % 60
  if (!hours) return `${remainder} min`
  if (!remainder) return `${hours} h`
  return `${hours} h ${remainder} min`
}

export function laborMatchesSearch(labor: WorkshopLabor, search: string) {
  const needle = search.trim().toLocaleLowerCase('es')
  if (!needle) return true
  return [
    labor.name,
    labor.service?.name,
    labor.workOrder.internalNumber,
    labor.workOrder.plate,
    labor.workOrder.vehicle?.brand,
    labor.workOrder.vehicle?.model,
    labor.staging?.stagingSlot.code,
  ].some((value) => value?.toLocaleLowerCase('es').includes(needle))
}
