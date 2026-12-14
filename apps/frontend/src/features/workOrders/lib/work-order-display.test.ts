import { describe, expect, it } from 'vitest'
import { getWorkOrderSearchText, getWorkOrderVehicleLabel } from './work-order-display'

const real = { internalNumber: '7', vehicle: { plate: '9999XYZ', brand: 'Renault', model: 'Clio' }, customer: { name: 'Ana' } }
const temporal = {
  internalNumber: '8',
  vehicle: null,
  vehiclePlateText: '1234ABC',
  vehicleBrandText: 'Seat',
  vehicleModelText: 'Ibiza',
  customer: null,
  customerContactName: 'Luis',
}

describe('getWorkOrderVehicleLabel (T-0076)', () => {
  it('vehículo dado de alta: matrícula y marca/modelo de la ficha', () => {
    expect(getWorkOrderVehicleLabel(real)).toBe('9999XYZ · Renault Clio')
  })

  it('vehículo temporal: matrícula y marca/modelo apuntados en la OT', () => {
    expect(getWorkOrderVehicleLabel(temporal)).toBe('1234ABC · Seat Ibiza')
  })

  it('sin marca ni modelo: solo la matrícula', () => {
    expect(getWorkOrderVehicleLabel({ vehicle: null, vehiclePlateText: '1234ABC' })).toBe('1234ABC')
  })

  it('sin vehículo: el texto de respaldo', () => {
    expect(getWorkOrderVehicleLabel({ vehicle: null })).toBe('Sin matrícula')
    expect(getWorkOrderVehicleLabel({ vehicle: null, vehiclePlateText: '' }, '—')).toBe('—')
  })
})

describe('getWorkOrderSearchText (T-0076)', () => {
  it('incluye número, matrícula, marca, modelo y cliente, también los temporales', () => {
    expect(getWorkOrderSearchText(temporal)).toBe('8 1234ABC Seat Ibiza Luis')
    expect(getWorkOrderSearchText(real)).toBe('7 9999XYZ Renault Clio Ana')
  })

  it('sin vehículo ni cliente: solo el número', () => {
    expect(getWorkOrderSearchText({ internalNumber: '3', vehicle: null, customer: null })).toBe('3')
  })
})
