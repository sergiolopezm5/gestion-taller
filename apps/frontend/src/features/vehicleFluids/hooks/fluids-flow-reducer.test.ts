import { describe, expect, it } from 'vitest'
import {
  fluidsFlowReducer,
  initialFluidsFlowState,
  minutesUntil,
  type FluidsFlowState,
} from '@/features/vehicleFluids/hooks/fluids-flow-reducer'
import { variants } from '@/features/vehicleFluids/testing/fixtures'

describe('fluidsFlowReducer', () => {
  it('arranca en idle', () => {
    expect(initialFluidsFlowState).toEqual({ step: 'idle' })
  })

  it('cada acción lleva al paso esperado con sus datos', () => {
    const r = fluidsFlowReducer
    const s = initialFluidsFlowState
    expect(r(s, { type: 'LOOKUP_START' })).toEqual({ step: 'looking' })
    expect(r(s, { type: 'SELECT_START' })).toEqual({ step: 'selecting' })
    expect(r(s, { type: 'VARIANTS', source: 'CASTROL', variants })).toEqual({
      step: 'choosing-variant',
      source: 'CASTROL',
      variants,
    })
    expect(r(s, { type: 'IADA_CHOOSE', candidates: [] })).toMatchObject({ step: 'choosing-iada', candidates: [] })
    expect(r(s, { type: 'UNAVAILABLE', tried: ['CASTROL', 'TOTALENERGIES'], reason: 'unavailable' })).toEqual({
      step: 'unavailable',
      tried: ['CASTROL', 'TOTALENERGIES'],
      reason: 'unavailable',
    })
    expect(r(s, { type: 'IADA_UNAVAILABLE' })).toEqual({ step: 'iada-unavailable' })
    expect(r(s, { type: 'RATE_LIMITED', retryAt: 5 })).toEqual({ step: 'rate-limited', retryAt: 5 })
    expect(r(s, { type: 'STALE' })).toEqual({ step: 'stale' })
    expect(r(s, { type: 'ERROR', message: 'x' })).toEqual({ step: 'error', message: 'x' })
  })

  it('DONE y RESET vuelven a idle desde cualquier paso', () => {
    const busy: FluidsFlowState = { step: 'rate-limited', retryAt: 1 }
    expect(fluidsFlowReducer(busy, { type: 'DONE' })).toEqual({ step: 'idle' })
    expect(fluidsFlowReducer(busy, { type: 'RESET' })).toEqual({ step: 'idle' })
  })

  it('minutesUntil redondea hacia arriba y nunca baja de 1', () => {
    expect(minutesUntil(1_000 + 61_000, 1_000)).toBe(2)
    expect(minutesUntil(1_000 + 60_000, 1_000)).toBe(1)
    expect(minutesUntil(500, 1_000)).toBe(1)
  })
})
