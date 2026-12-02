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
  resolved: Record<string, unknown>
  doubts: ActionDoubt[]
  warnings: string[]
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

export interface UpdateDraftInput {
  revision: number
  transcript?: string
  actions?: Array<{ key: string; resolved: Record<string, string> }>
}
