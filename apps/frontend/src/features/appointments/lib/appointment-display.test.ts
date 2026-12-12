import { describe, expect, it } from 'vitest'
import { APPOINTMENT_TITLE_MAX, buildAppointmentTitle } from './appointment-display'

const name = (char: string, length: number) => ({ name: char.repeat(length) })

describe('buildAppointmentTitle (D-363, T-0057)', () => {
  it('dos servicios de 150 caracteres → título de 200 como mucho, terminado en «…»', () => {
    const title = buildAppointmentTitle([name('a', 150), name('b', 150)])
    expect(title.length).toBeLessThanOrEqual(APPOINTMENT_TITLE_MAX)
    expect(title.startsWith('2 servicios: ')).toBe(true)
    expect(title.endsWith('…')).toBe(true)
  })

  it('un servicio de 200 caracteres se queda igual; de 250 se recorta', () => {
    expect(buildAppointmentTitle([name('a', 200)])).toBe('a'.repeat(200))
    expect(buildAppointmentTitle([name('a', 250)]).length).toBe(APPOINTMENT_TITLE_MAX)
  })

  it('títulos cortos sin cambios', () => {
    expect(buildAppointmentTitle([{ name: ' Aceite ' }])).toBe('Aceite')
    expect(buildAppointmentTitle([{ name: 'Aceite' }, { name: 'Filtros' }])).toBe('2 servicios: Aceite, Filtros')
    expect(buildAppointmentTitle([{ name: 'A' }, { name: 'B' }, { name: 'C' }])).toBe('3 servicios: A, B…')
    expect(buildAppointmentTitle([{ name: '  ' }])).toBe('')
  })
})
