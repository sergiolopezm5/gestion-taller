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
export type ActionType = 'CLOCK_START' | 'CLOCK_STOP' | 'ADD_LABOR' | 'ADD_MATERIAL' | 'CREATE_WORK_ORDER' | (string & {})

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
  kind: 'MULTIPLE' | 'MISSING' | (string & {})
  options?: DoubtOption[]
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
  customerContactName?: string
  customerContactPhone?: string
  jobs?: PatchJob[]
}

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
