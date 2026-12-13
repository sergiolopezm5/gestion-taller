import { describe, expect, it } from 'vitest'
import { formatMissingInfo, getWorkOrderMissingInfo } from './work-order-missing-info'

const complete = {
  km: 120000,
  consent: { signedAt: '2026-12-10T09:00:00Z' },
  customer: { name: 'Ana Pérez', phone: '600000000' },
  vehicle: { plate: '1234ABC', brand: 'Seat', model: 'Ibiza', vin: 'VSSZZZ6JZ9R000000' },
}

describe('getWorkOrderMissingInfo', () => {
  it('no avisa de nada con la OT completa', () => {
    expect(getWorkOrderMissingInfo(complete)).toEqual({ customer: [], vehicle: [], data: [], consent: [] })
  })

  it('avisa del cliente sin asignar (sin ficha ni datos temporales)', () => {
    expect(getWorkOrderMissingInfo({ ...complete, customer: null }).customer).toEqual(['cliente'])
  })

  it('avisa del cliente con ficha pero sin teléfono', () => {
    expect(getWorkOrderMissingInfo({ ...complete, customer: { name: 'Ana', phone: null } }).customer).toEqual([
      'teléfono',
    ])
  })

  it('el cliente temporal con teléfono cuenta como completo; sin teléfono, avisa', () => {
    const base = { ...complete, customer: null }
    expect(
      getWorkOrderMissingInfo({ ...base, customerContactName: 'Ana', customerContactPhone: '600000000' }).customer,
    ).toEqual([])
    expect(getWorkOrderMissingInfo({ ...base, customerContactName: 'Ana' }).customer).toEqual(['teléfono'])
  })

  it('avisa del vehículo sin asignar, sin listar marca, modelo ni VIN', () => {
    expect(getWorkOrderMissingInfo({ ...complete, vehicle: null }).vehicle).toEqual(['vehículo'])
  })

  it('avisa del vehículo temporal sin marca', () => {
    const order = { ...complete, vehicle: null, vehiclePlateText: '1234ABC', vehicleModelText: 'Ibiza' }
    expect(getWorkOrderMissingInfo(order).vehicle).toEqual(['ficha del vehículo', 'marca'])
  })

  it('avisa del vehículo temporal solo con matrícula', () => {
    const order = { ...complete, vehicle: null, vehiclePlateText: '1234ABC' }
    expect(getWorkOrderMissingInfo(order).vehicle).toEqual(['ficha del vehículo', 'marca', 'modelo'])
  })

  it('avisa de marca, modelo y VIN que falten en la ficha', () => {
    const order = { ...complete, vehicle: { plate: '1234ABC', brand: 'Seat', model: ' ', vin: null } }
    expect(getWorkOrderMissingInfo(order).vehicle).toEqual(['modelo', 'VIN'])
  })

  it('avisa de los km sin anotar, pero no de 0 km', () => {
    expect(getWorkOrderMissingInfo({ ...complete, km: null }).data).toEqual(['km'])
    expect(getWorkOrderMissingInfo({ ...complete, km: 0 }).data).toEqual([])
  })

  it('avisa de la firma pendiente', () => {
    expect(getWorkOrderMissingInfo({ ...complete, consent: null }).consent).toEqual(['firma'])
  })

  it('la OT RO26-000003 (sin cliente, vehículo temporal, sin km ni firma) avisa en todos los bloques', () => {
    const order = { km: null, consent: null, customer: null, vehicle: null, vehiclePlateText: '9999XYZ' }
    expect(getWorkOrderMissingInfo(order)).toEqual({
      customer: ['cliente'],
      vehicle: ['ficha del vehículo', 'marca', 'modelo'],
      data: ['km'],
      consent: ['firma'],
    })
  })
})

describe('formatMissingInfo', () => {
  it('redacta la lista', () => {
    expect(formatMissingInfo([])).toBe('')
    expect(formatMissingInfo(['teléfono'])).toBe('Falta teléfono')
    expect(formatMissingInfo(['marca', 'modelo', 'VIN'])).toBe('Falta marca, modelo y VIN')
  })
})
