import type {
  FluidSourceName,
  FluidVariant,
  IadaCandidate,
  IadaPreselect,
} from '@/features/vehicleFluids/model/types'

/** Por qué una fuente no dio fluidos: no tiene la matrícula o no respondió (caída, WAF, 403). */
export type FluidsUnavailableReason = 'not-found' | 'unavailable'

/** Estado del flujo «consultar → elegir variante → cruzar con IADA». Solo avanza al pulsar. */
export type FluidsFlowState =
  | { step: 'idle' }
  | { step: 'looking' }
  | { step: 'selecting' }
  | { step: 'choosing-variant'; source: FluidSourceName; variants: FluidVariant[] }
  | { step: 'choosing-iada'; candidates: IadaCandidate[]; preselect?: IadaPreselect }
  | { step: 'unavailable'; tried: FluidSourceName[]; reason: FluidsUnavailableReason }
  | { step: 'iada-unavailable' }
  | { step: 'rate-limited'; retryAt: number }
  | { step: 'stale' }
  | { step: 'error'; message: string }

export type FluidsFlowAction =
  | { type: 'LOOKUP_START' }
  | { type: 'SELECT_START' }
  | { type: 'VARIANTS'; source: FluidSourceName; variants: FluidVariant[] }
  | { type: 'IADA_CHOOSE'; candidates: IadaCandidate[]; preselect?: IadaPreselect }
  | { type: 'UNAVAILABLE'; tried: FluidSourceName[]; reason: FluidsUnavailableReason }
  | { type: 'IADA_UNAVAILABLE' }
  | { type: 'RATE_LIMITED'; retryAt: number }
  | { type: 'STALE' }
  | { type: 'ERROR'; message: string }
  | { type: 'DONE' }
  | { type: 'RESET' }

export const initialFluidsFlowState: FluidsFlowState = { step: 'idle' }

export function fluidsFlowReducer(state: FluidsFlowState, action: FluidsFlowAction): FluidsFlowState {
  switch (action.type) {
    case 'LOOKUP_START':
      return { step: 'looking' }
    case 'SELECT_START':
      return { step: 'selecting' }
    case 'VARIANTS':
      return { step: 'choosing-variant', source: action.source, variants: action.variants }
    case 'IADA_CHOOSE':
      return { step: 'choosing-iada', candidates: action.candidates, preselect: action.preselect }
    case 'UNAVAILABLE':
      return { step: 'unavailable', tried: action.tried, reason: action.reason }
    case 'IADA_UNAVAILABLE':
      return { step: 'iada-unavailable' }
    case 'RATE_LIMITED':
      return { step: 'rate-limited', retryAt: action.retryAt }
    case 'STALE':
      return { step: 'stale' }
    case 'ERROR':
      return { step: 'error', message: action.message }
    case 'DONE':
    case 'RESET':
      return initialFluidsFlowState
    default:
      return state
  }
}

/** Minutos que faltan para `retryAt` (mínimo 1). */
export function minutesUntil(retryAt: number, now = Date.now()) {
  return Math.max(1, Math.ceil((retryAt - now) / 60_000))
}
