import { describe, expect, it } from 'vitest'
import {
  configuredSources,
  consultedBySource,
  primaryVehicleLabel,
  productPageUrl,
  providerPrivacyNote,
} from '@/features/vehicleFluids/lib/providers'
import { castrolProfile, iadaProfile, profile } from '@/features/vehicleFluids/testing/fixtures'

describe('providers', () => {
  it('configuredSources: todos si el backend no lo dice; si no, solo los configurados en su orden', () => {
    expect(configuredSources()).toEqual(['CASTROL', 'TOTALENERGIES', 'IADA'])
    expect(
      configuredSources([
        { source: 'IADA', configured: true },
        { source: 'CASTROL', configured: true },
        { source: 'TOTALENERGIES', configured: false },
      ]),
    ).toEqual(['CASTROL', 'IADA'])
  })

  it('providerPrivacyNote: solo Castrol y TotalEnergies reciben la matrícula', () => {
    expect(providerPrivacyNote(['CASTROL', 'TOTALENERGIES', 'IADA'])).toBe(
      'Castrol y TotalEnergies reciben solo la matrícula. En IADA eliges tú el vehículo; no recibe la matrícula.',
    )
    expect(providerPrivacyNote(['TOTALENERGIES'])).toBe('TotalEnergies recibe solo la matrícula.')
    expect(providerPrivacyNote(['IADA'])).toBe('En IADA eliges tú el vehículo; no recibe la matrícula.')
    expect(providerPrivacyNote([])).toBe('')
  })

  it('consultedBySource: una vez por fuente, con la última fecha', () => {
    const later = profile('CASTROL', [], { fetchedAt: '2026-12-12T10:00:00.000Z' })
    expect(consultedBySource([castrolProfile, iadaProfile, later])).toEqual([
      ['CASTROL', '2026-12-12T10:00:00.000Z'],
      ['IADA', iadaProfile.fetchedAt],
    ])
  })
})

describe('productPageUrl (T-0085)', () => {
  it('Castrol: buscador oficial con page=product e id codificado', () => {
    expect(productPageUrl('CASTROL', '469579')).toBe(
      'https://www.castrol.com/es_es/spain/home/product-finder.html?page=product&id=469579',
    )
    expect(productPageUrl('CASTROL', 'a&b c')).toBe(
      'https://www.castrol.com/es_es/spain/home/product-finder.html?page=product&id=a%26b%20c',
    )
  })

  it('IADA: página de producto con el slug codificado', () => {
    expect(productPageUrl('IADA', 'glyco-e-cool')).toBe('https://www.iada.es/product/glyco-e-cool/')
    expect(productPageUrl('IADA', '../x?y')).toBe('https://www.iada.es/product/..%2Fx%3Fy/')
  })

  it('TotalEnergies o sin id: sin enlace', () => {
    expect(productPageUrl('TOTALENERGIES', 'uid')).toBeNull()
    expect(productPageUrl('CASTROL', undefined)).toBeNull()
    expect(productPageUrl('IADA', '')).toBeNull()
  })
})

describe('primaryVehicleLabel (T-0085)', () => {
  it('la de la consulta por matrícula aunque IADA vaya antes; si solo hay IADA, la suya', () => {
    const iada = profile('IADA', [], { vehicleLabel: 'IADA' })
    const total = profile('TOTALENERGIES', [], { vehicleLabel: 'Total' })
    expect(primaryVehicleLabel([iada, total])).toBe('Total')
    expect(primaryVehicleLabel([iada])).toBe('IADA')
    expect(primaryVehicleLabel([])).toBeNull()
  })
})
