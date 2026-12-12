import type { AgendaEventType } from '@/features/agenda/model/types'
import type {
  CalendarImportApplyRow,
  CalendarImportPreviewRow,
} from '@/features/calendarIntegrations/model/types'

/** Como qué se importa cada evento: cita de taller o evento de un tipo. */
export type ImportChoice = 'APPOINTMENT' | `EVENT:${AgendaEventType}`

export type ImportRowState = {
  /** La casilla: solo se importa lo marcado. */
  checked: boolean
  choice: ImportChoice
  /** Matrícula de la cita cuando no se ha encontrado el vehículo. */
  plateText: string
  /** Mecánico ausente (solo ausencias). */
  userId: string | null
  /** Bloquea la capacidad del taller (o del mecánico) mientras dura. */
  blocksCapacity: boolean
}

export const IMPORT_CHOICE_OPTIONS: Array<{ value: ImportChoice; label: string }> = [
  { value: 'APPOINTMENT', label: 'Cita de taller' },
  { value: 'EVENT:MEDICAL', label: 'Médico' },
  { value: 'EVENT:COURSE', label: 'Curso / formación' },
  { value: 'EVENT:PERSONAL', label: 'Personal' },
  { value: 'EVENT:ABSENCE', label: 'Ausencia / vacaciones' },
  { value: 'EVENT:CLOSURE', label: 'Taller cerrado / festivo' },
  { value: 'EVENT:WORK', label: 'Otro de trabajo' },
  { value: 'EVENT:OTHER', label: 'Otro' },
]

export function choiceEventType(choice: ImportChoice): AgendaEventType | null {
  return choice.startsWith('EVENT:') ? (choice.slice(6) as AgendaEventType) : null
}

export function defaultBlocksCapacity(choice: ImportChoice, userId: string | null) {
  const eventType = choiceEventType(choice)
  return eventType === 'CLOSURE' || (eventType === 'ABSENCE' && Boolean(userId))
}

/** Se puede marcar todo menos lo que ya está en la agenda. */
export function isSelectable(row: CalendarImportPreviewRow) {
  return !row.alreadyImported
}

/** Marcados por defecto: los nuevos. Los posibles duplicados empiezan sin marcar. */
export function initialRowState(row: CalendarImportPreviewRow): ImportRowState {
  const choice: ImportChoice = row.suggestion.kind === 'APPOINTMENT' ? 'APPOINTMENT' : `EVENT:${row.suggestion.eventType}`
  return {
    checked: isSelectable(row) && !row.possibleDuplicateOf,
    choice,
    plateText: row.vehicle?.plate ?? row.plate ?? '',
    userId: null,
    blocksCapacity: row.suggestion.blocksCapacity,
  }
}

/** Cambia el tipo y recalcula lo que depende de él. */
export function withChoice(state: ImportRowState, choice: ImportChoice): ImportRowState {
  const userId = choiceEventType(choice) === 'ABSENCE' ? state.userId : null
  return { ...state, choice, userId, blocksCapacity: defaultBlocksCapacity(choice, userId) }
}

export function withChecked(row: CalendarImportPreviewRow, state: ImportRowState, checked: boolean): ImportRowState {
  return { ...state, checked: checked && isSelectable(row) }
}

export function withMechanic(state: ImportRowState, userId: string | null): ImportRowState {
  return { ...state, userId, blocksCapacity: defaultBlocksCapacity(state.choice, userId) }
}

function joinNotes(row: CalendarImportPreviewRow) {
  const parts = [row.description?.trim(), row.location?.trim() ? `Lugar: ${row.location.trim()}` : null]
  const text = parts.filter(Boolean).join('\n\n')
  return text || null
}

export function toApplyRow(row: CalendarImportPreviewRow, state: ImportRowState): CalendarImportApplyRow | null {
  if (!isSelectable(row) || !state.checked) return null
  const base = {
    key: row.key,
    uid: row.uid,
    title: row.title,
    notes: joinNotes(row),
    startAt: row.startAt,
    endAt: row.endAt,
    allDay: row.allDay,
    isRecurring: row.isRecurring,
  }
  if (state.choice === 'APPOINTMENT') {
    const plate = state.plateText.trim().toUpperCase()
    const keepVehicle = row.vehicle && plate.replace(/[\s-]/g, '') === row.vehicle.plate.replace(/[\s-]/g, '').toUpperCase()
    return {
      ...base,
      kind: 'APPOINTMENT',
      vehicleId: keepVehicle ? row.vehicle!.id : null,
      customerId: keepVehicle ? row.vehicle!.customerId : (row.customer?.id ?? null),
      plateText: keepVehicle ? null : plate || null,
      phone: row.phone,
    }
  }
  return {
    ...base,
    kind: 'EVENT',
    eventType: choiceEventType(state.choice) ?? 'OTHER',
    blocksCapacity: state.blocksCapacity,
    userId: state.userId,
  }
}
