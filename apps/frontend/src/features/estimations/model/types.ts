export type EstimateSource = 'MANUAL' | 'HISTORY' | 'TEMPLATE' | 'AI'
export type EstimateConfidence = 'high' | 'medium' | 'low'
export type AiProvider = 'NONE' | 'GEMINI' | 'OPENAI_COMPATIBLE'
export type AiStatus = 'OK' | 'CACHED' | 'DISABLED' | 'NOT_NEEDED' | 'ERROR'

export type EstimateRequest = {
  vehicleId?: string | null
  vehicle?: { brand?: string | null; model?: string | null; year?: number | null; engineType?: string | null }
  jobs: Array<{ key: string; name: string; description?: string | null }>
  useAi?: boolean
}

export type HistoryStats = {
  cases: number
  medianMinutes: number
  p75Minutes: number
  level: 'ENGINE' | 'MODEL' | 'BRAND' | 'ANY'
  confidence: EstimateConfidence
}

export type JobEstimateView = {
  key: string
  name: string
  suggestion: {
    minutes: number
    source: Exclude<EstimateSource, 'MANUAL'>
    confidence: EstimateConfidence
    requiresBay: boolean
    requiresBaySource: 'AI' | 'RULE'
    estimateId: string
  } | null
  history: HistoryStats | null
  ai: { minutes: number; confidence: EstimateConfidence; requiresBay: boolean; assumptions: string; cached: boolean } | null
  templateMinutes: number | null
  requiresBay: boolean
}

export type EstimateResponse = {
  vehicle: { brand: string | null; model: string | null; year: number | null; engine: string | null } | null
  aiStatus: AiStatus
  aiMessage: string | null
  jobs: JobEstimateView[]
}

/** Estimación aceptada en un trabajo del formulario. */
export type AcceptedEstimate = {
  estimateId: string
  source: Exclude<EstimateSource, 'MANUAL'>
  confidence: EstimateConfidence
  minutes: number
  requiresBay: boolean
}

export type AiSettings = {
  provider: AiProvider
  model: string | null
  baseUrl: string | null
  hasApiKey: boolean
  apiKeyPreview: string | null
  defaults: {
    GEMINI: { model: string; baseUrl: null }
    OPENAI_COMPATIBLE: { model: string; baseUrl: string }
  }
}

export type UpdateAiSettingsDto = {
  provider: AiProvider
  model?: string | null
  baseUrl?: string | null
  apiKey?: string | null
}
