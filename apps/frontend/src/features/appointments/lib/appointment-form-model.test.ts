import { describe, expect, it } from 'vitest'
import { followServicesDelta } from '@/features/appointments/lib/appointment-form-model'
import { newVisit } from '@/features/planning/lib/visits'

const visit = (durationMinutes: number, extra: Parameters<typeof newVisit>[0] = {}) => newVisit({ id: 's', durationMinutes, ...extra })

describe('followServicesDelta (T-0070)', () => {
  it('la única visita editable crece y mengua lo que cambian los servicios', () => {
    expect(followServicesDelta([visit(30)], 60)[0].durationMinutes).toBe(90)
    expect(followServicesDelta([visit(90)], -60)[0].durationMinutes).toBe(30)
  })

  it('nunca baja de 5 min, y el redondeo no se acumula', () => {
    const down = followServicesDelta([visit(30)], -30)
    expect(down[0].durationMinutes).toBe(5)
    expect(followServicesDelta(down, 45)[0].durationMinutes).toBe(45)
  })

  it('si otra acción cambió la duración, parte de la duración visible', () => {
    const down = followServicesDelta([visit(30)], -30)
    const edited = [{ ...down[0], durationMinutes: 20 }]
    expect(followServicesDelta(edited, 10)[0].durationMinutes).toBe(30)
  })

  it('no toca nada sin cambio, con la duración cambiada a mano, con varias editables o si solo hay bloqueadas', () => {
    const one = [visit(30)]
    expect(followServicesDelta(one, 0)).toBe(one)
    const touched = [visit(30, { durationTouched: true })]
    expect(followServicesDelta(touched, 60)).toBe(touched)
    const two = [visit(30), visit(30)]
    expect(followServicesDelta(two, 60)).toBe(two)
    const locked = [visit(30, { status: 'IN_PROGRESS' })]
    expect(followServicesDelta(locked, 60)).toBe(locked)
  })

  it('las visitas empezadas o terminadas no cuentan: sigue la única editable', () => {
    const result = followServicesDelta([visit(30, { status: 'DONE' }), visit(30)], 60)
    expect(result.map((item) => item.durationMinutes)).toEqual([30, 90])
  })
})
