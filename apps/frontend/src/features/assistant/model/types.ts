/** Tipos espejo del contrato de `/assistant` (backend: `apps/backend/src/assistant`). */

export type SttProvider = 'BROWSER' | 'GROQ_WHISPER' | 'GEMINI' | 'OPENAI'

export type CapabilityMissing = 'PLAN' | 'AI_CONFIG' | 'STT_KEY'

export type ActionMode = 'TAP' | 'APPROVAL' | 'BLOCKED'

export interface AssistantCapabilities {
  enabled: boolean
  voiceAiAllowed: boolean
  stt: { effective: SttProvider; configured: SttProvider | null }
  missing: CapabilityMissing[]
  /** Por tipo de acción; el backend puede añadir tipos nuevos. */
  actions: Record<string, { mode: ActionMode; reason: string | null }>
}

export interface AssistantSettings {
  enabled: boolean
  voiceAiAllowed: boolean
  sttProvider: SttProvider | null
  sttModel: string | null
  hasApiKey: boolean
  /** Últimos 4 caracteres de la clave. */
  apiKeyPreview: string | null
}

export interface UpdateAssistantSettingsInput {
  enabled?: boolean
  /** null vuelve a "sin elegir" (el efectivo lo decide el plan). */
  sttProvider?: SttProvider | null
  sttModel?: string | null
  /** Cadena vacía o null borra la clave guardada. */
  apiKey?: string | null
}

export interface SttTestResult {
  ok: boolean
  provider: SttProvider
  message: string
}

export type DraftStatus = 'OPEN' | 'PENDING_APPROVAL' | 'APPLIED' | 'REJECTED' | 'DISCARDED'

export type DraftSource = 'VOICE_CLOUD' | 'VOICE_BROWSER' | 'TEXT'

/** Se admite un `string` abierto: T-0019b añade tipos y estados sin romper esta pantalla. */
export type ActionType =
  | 'CLOCK_START'
  | 'CLOCK_STOP'
  | 'ADD_LABOR'
  | 'ADD_MATERIAL'
  | 'CREATE_WORK_ORDER'
  | 'CREATE_APPOINTMENT'
  | 'RESCHEDULE_APPOINTMENT'
  | 'SET_APPOINTMENT_STATUS'
  | 'ADD_APPOINTMENT_JOBS'
  | 'ASSIGN_APPOINTMENT_MECHANIC'
  | (string & {})

export type ActionStatus =
  | 'READY'
  | 'NEEDS_INPUT'
  | 'BLOCKED'
  | 'PENDING_APPROVAL'
  | 'APPLIED'
  | 'FAILED'
  | 'REJECTED'
  | (string & {})

export interface DoubtOption {
  id: string
  label: string
}

export interface ActionDoubt {
  /** Campo de `resolved` que se corrige (p. ej. `workOrderId`, `workOrderServiceId`). */
  field: string
  /**
   * `MULTIPLE` y `MISSING` dejan la acción en `NEEDS_INPUT`. `CHOICE` no: ya hay una opción por
   * defecto (`defaultOptionId`) aplicada y el usuario solo puede cambiarla.
   */
  kind: 'MULTIPLE' | 'MISSING' | 'CHOICE' | (string & {})
  options?: DoubtOption[]
  /** Solo en `CHOICE`: la opción que ya está elegida en `resolved`. */
  defaultOptionId?: string
  /** Explicación del backend (p. ej. «No hay ninguna cita de la 1234 BCD en ese momento…»). */
  message?: string
}

export type AppointmentStatus = 'SCHEDULED' | 'CONFIRMED' | 'CANCELLED' | 'NO_SHOW'

/** Cita identificada o candidata en las acciones sobre citas existentes (`resolved.appointment` y `resolved.candidates`). */
export interface AppointmentRef {
  id: string
  /** ISO UTC; `null` en una cita de solo día (sin hora). */
  startAt: string | null
  endAt: string | null
  /** `AAAA-MM-DD` si la cita es de solo día (sin hora). */
  scheduledDate: string | null
  status: AppointmentStatus
  title: string
  /** Matrícula formateada (vehículo del taller o texto temporal). */
  plate: string | null
  workOrderId: string | null
  /** «Viernes 4 de diciembre, 09:00 · 1234 BCD · Frenos» (+ « (anulada)» o « (no se presentó)»). */
  label: string
}

/** Tipo de dato extraído de la frase (T-0027a). Cerrado: el mapa a color e icono vive en `entity-kinds.ts`. */
export type EntityKind =
  | 'PLATE'
  | 'WORK_ORDER'
  | 'JOB'
  | 'DURATION'
  | 'RATE'
  | 'NOTE'
  | 'MATERIAL'
  | 'QUANTITY'
  | 'PERSON'
  | 'PHONE'
  | 'DAY'
  | 'TIME'
  | 'MECHANIC'
  | 'APPOINTMENT'
  | 'STATUS'

/** Dato de una acción con su posición en la frase (`start`/`end`, solo si `source` es `SAID`). */
export interface DraftEntity {
  /** `<actionKey>.<slot>`: `plate`, `workOrder`, `person`, `phone`, `mechanic`, `appointment`, `day`, `time`, `jobs.N`, `jobs.N.minutes`, `job`, `minutes`, `rate`, `note`, `material`, `quantity`, `status`. */
  id: string
  kind: EntityKind
  field: string | null
  start: number | null
  end: number | null
  source: 'SAID' | 'INFERRED'
  /** Valor actual (refleja las ediciones); `null` si falta y hay una duda abierta. */
  label: string | null
  status: 'OK' | 'DOUBT' | 'WARNING'
  /** El usuario lo corrigió. */
  edited: boolean
  /** Solo del front (D-235): fila vacía para poner un dato que no se dictó («Sin tarifa», «Añadir nota»). */
  empty?: boolean
}

export interface DraftAction {
  key: string
  type: ActionType
  status: ActionStatus
  blockedReason: string | null
  input: Record<string, unknown>
  resolved: Record<string, unknown>
  doubts: ActionDoubt[]
  warnings: string[]
  /** Datos de la acción con su posición en la frase. Ausente o vacío en borradores anteriores a T-0027a. */
  entities?: DraftEntity[]
  /** Lo que dejó la acción al aplicarse (`workOrderId` al crear una OT). */
  result: Record<string, unknown> | null
  error: string | null
}

export interface AssistantDraft {
  id: string
  status: DraftStatus
  source: DraftSource
  transcript: string
  contextWorkOrderId: string | null
  actions: DraftAction[]
  notice: string | null
  notUnderstood: string[]
  revision: number
  authorUserId: string
  authorRole: string
  /** Solo en la lista y el detalle (nombre o email del autor); `null` en el resto de respuestas. */
  authorName: string | null
  /** OT principal sobre la que actúa el borrador. */
  workOrderId: string | null
  rejectReason: string | null
  createdAt: string
  appliedAt: string | null
  expiresAt: string
}

export interface CreateTextDraftInput {
  text: string
  source: 'TEXT' | 'VOICE_BROWSER'
  contextWorkOrderId?: string
}

export interface CreateAudioDraftInput {
  audio: Blob
  fileName: string
  contextWorkOrderId?: string
}

/** Corrección de `resolved` que admite el backend (`ResolvedPatchDto`); solo se manda lo cambiado. */
export interface ResolvedPatch {
  workOrderId?: string
  workOrderServiceId?: string
  workOrderServiceLaborId?: string
  timeEntryId?: string
  // CLOCK_START
  /** Vacío la borra. */
  notes?: string
  // ADD_LABOR y ADD_MATERIAL (`serviceId` admite `'none'` = sin trabajo concreto)
  serviceId?: string
  newServiceName?: string
  minutes?: number
  /** Cadena `^\d{1,4}(\.\d{1,2})?$` o `null` (sin tarifa a propósito). */
  rateSnapshot?: string | null
  /** Una línea, ≤120; vacío la borra. */
  note?: string
  // ADD_MATERIAL
  inventoryItemId?: string
  isPlaceholder?: boolean
  placeholderLabel?: string
  quantity?: number
  unit?: string
  // CREATE_WORK_ORDER
  vehicleId?: string
  /** Matrícula temporal; no se manda junto a `vehicleId`. */
  vehiclePlateText?: string
  /** Marca y modelo del vehículo temporal (opcionales; `''` los borra). Tampoco van con `vehicleId`. */
  vehicleBrandText?: string
  vehicleModelText?: string
  customerContactName?: string
  customerContactPhone?: string
  jobs?: PatchJob[]
  // CREATE_APPOINTMENT (admite además vehicleId, vehiclePlateText, contacto, jobs y notes) y RESCHEDULE_APPOINTMENT
  /** Hueco propuesto (id sintético `startAtISO|mechanicId|bayId` de las opciones de la duda `slot`). No va con `startAt`. */
  slotId?: string
  /** «Otra hora»: ISO 8601 con zona, no pasada. No va con `slotId`. */
  startAt?: string
  /** «Otra hora» con «Sin hora»: día `AAAA-MM-DD` no pasado (crear y mover). No va con `slotId` ni `startAt`. */
  scheduledDate?: string
  /** Mecánico planificable. `null` = sin mecánico (crear y mover); en ASSIGN_APPOINTMENT_MECHANIC es obligatorio. */
  mechanicId?: string | null
  /** `true` vuelve a pedir huecos o a localizar la cita (tras un `FAILED`); vale en las cinco acciones de cita. */
  refreshSlots?: true
  // RESCHEDULE_APPOINTMENT, SET_APPOINTMENT_STATUS, ADD_APPOINTMENT_JOBS y ASSIGN_APPOINTMENT_MECHANIC
  /** Cita elegida entre `resolved.candidates` (otro id da 400). Al cambiarla se pierden hueco, mecánico y minutos. */
  appointmentId?: string
  // SET_APPOINTMENT_STATUS
  newStatus?: Exclude<AppointmentStatus, 'CONFIRMED'>
  // ADD_APPOINTMENT_JOBS: `jobs` sustituye a los trabajos nuevos (los existentes de la cita no se tocan)
}

/**
 * Corrige un campo de una acción. `onInlineError` recibe el motivo si el backend rechaza el dato
 * (400), para pintarlo junto al control; sin él, el error va al aviso general del panel.
 */
export type PatchHandler = (actionKey: string, resolved: ResolvedPatch, onInlineError?: (message: string) => void) => void

export interface PatchJob {
  name: string
  estimatedMinutes: number
}

export interface UpdateDraftInput {
  revision: number
  transcript?: string
  actions?: Array<{ key: string; resolved: ResolvedPatch }>
}

export interface RedictateTextInput {
  revision: number
  text: string
  source: 'TEXT' | 'VOICE_BROWSER'
}

export interface RedictateAudioInput {
  revision: number
  audio: Blob
  fileName: string
}

export type DraftScope = 'mine' | 'approval'

export interface ListDraftsParams {
  scope: DraftScope
  status?: DraftStatus
  page?: number
  pageSize?: number
}

export type LookupKind = 'work-orders' | 'vehicles'

export interface LookupResponse {
  items: DoubtOption[]
  total: number
}

export interface DraftListResponse {
  items: AssistantDraft[]
  total: number
  page: number
  pageSize: number
}
