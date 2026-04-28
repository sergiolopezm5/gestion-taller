import type { AppointmentStatus } from '@/features/appointments/model/types'

export const STATUS_LABELS: Record<AppointmentStatus, string> = {
  SCHEDULED: 'Programada',
  CONFIRMED: 'Confirmada',
  COMPLETED: 'Completada',
  CANCELLED: 'Cancelada',
  NO_SHOW: 'No presentado',
}

export const STATUS_DOT_COLORS: Record<AppointmentStatus, string> = {
  SCHEDULED: 'bg-primary',
  CONFIRMED: 'bg-green-500',
  CANCELLED: 'bg-muted-foreground/50',
  NO_SHOW: 'bg-destructive',
  COMPLETED: 'bg-muted-foreground',
}
