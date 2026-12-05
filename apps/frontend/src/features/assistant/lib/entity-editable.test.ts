import { describe, expect, it } from 'vitest'
import { hasEntityEditor } from './entity-editable'

describe('hasEntityEditor', () => {
  it('el fichaje que se para y los tipos desconocidos son de solo lectura', () => {
    expect(hasEntityEditor({ type: 'CLOCK_STOP' }, 'WORK_ORDER')).toBe(false)
    expect(hasEntityEditor({ type: 'OTRA' }, 'PLATE')).toBe(false)
  })

  it('cada acción edita sus datos', () => {
    expect(hasEntityEditor({ type: 'CREATE_APPOINTMENT' }, 'DAY')).toBe(true)
    expect(hasEntityEditor({ type: 'ADD_LABOR' }, 'RATE')).toBe(true)
    expect(hasEntityEditor({ type: 'SET_APPOINTMENT_STATUS' }, 'STATUS')).toBe(true)
  })

  it('un dato sin control en esa acción no se edita', () => {
    expect(hasEntityEditor({ type: 'CREATE_WORK_ORDER' }, 'NOTE')).toBe(false)
    expect(hasEntityEditor({ type: 'ADD_MATERIAL' }, 'RATE')).toBe(false)
  })
})
