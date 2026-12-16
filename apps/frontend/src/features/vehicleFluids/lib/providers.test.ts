import { describe, expect, it } from 'vitest'
import {
  configuredSources,
  consultedBySource,
  primaryVehicleLabel,
  productPageUrl,
  providerPrivacyNote,
  webLookupUrl,
} from '@/features/vehicleFluids/lib/providers'
import { castrolProfile, iadaProfile, profile } from '@/features/vehicleFluids/testing/fixtures'

describe('providers', () => {
  it('configuredSources: todos si el backend no lo dice; si no, solo los configurados en su orden', () => {
    expect(configuredSources()).toEqual(['CASTROL', 'MOTUL', 'SHELL', 'ENI', 'IADA'])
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

  it('Motul: consultable, matrícula y mención de que reutiliza Castrol', () => {
    expect(configuredSources([{ source: 'MOTUL', configured: true }])).toEqual(['MOTUL'])
    expect(providerPrivacyNote(['CASTROL', 'MOTUL', 'IADA'])).toBe(
      'Castrol y Motul reciben solo la matrícula. Motul reutiliza el vehículo ya consultado en Castrol sin volver a enviar la matrícula. En IADA eliges tú el vehículo; no recibe la matrícula.',
    )
    expect(productPageUrl('MOTUL', 'a b')).toBe('https://www.motul.com/es-ES/products/a%20b')
  })

  it('Eni: no figura entre los que reciben la matrícula y avisa de Castrol', () => {
    expect(providerPrivacyNote(['CASTROL', 'ENI', 'IADA'])).toBe(
      'Castrol recibe solo la matrícula. Al consultar Eni, la matrícula puede enviarse a Castrol para identificar el vehículo; a Eni solo llega su identificador. En IADA eliges tú el vehículo; no recibe la matrícula.',
    )
    expect(productPageUrl('ENI', 'i-sint')).toBeNull()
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

describe('configuredSources sin TotalEnergies (T-0087, D-478)', () => {
  it('no se ofrece para consultar aunque el backend la diga configurada', () => {
    expect(
      configuredSources([
        { source: 'CASTROL', configured: true },
        { source: 'TOTALENERGIES', configured: true },
        { source: 'IADA', configured: true },
      ]),
    ).toEqual(['CASTROL', 'IADA'])
    expect(configuredSources([{ source: 'TOTALENERGIES', configured: true }])).toEqual([])
  })
})

describe('webLookupUrl (T-0087)', () => {
  it.each(['5502NCV', '5502 ncv', '55-02-NCV', ' 5502-ncv '])('URL exacta de cada marca con «%s»', (raw) => {
    expect(webLookupUrl('TOTALENERGIES', raw)).toBe(
      'https://lubconsult.totalenergies.com/TOTALSPAIN/plate/5502NCV?configuration=68',
    )
    expect(webLookupUrl('ELF', raw)).toBe('https://lubconsult.totalenergies.com/ELFSPAIN/plate/5502NCV?configuration=356')
    expect(webLookupUrl('GULF', raw)).toBe('https://lubconsult.totalenergies.com/GULFSPAIN/plate/5502NCV?configuration=355')
    expect(webLookupUrl('REPSOL', raw)).toBe(
      'https://lubricants.repsol.com/es/productos/buscador-por-matricula/?licensePlate=5502NCV&country=ES&vehicleType=car',
    )
    expect(webLookupUrl('PETRONAS', raw)).toBe(
      'https://es.pli-petronas.com/es/lubricantes#/spain?searchMode=vrn&searchType=input&inputSearch=5502NCV',
    )
  })

  it('nada de la entrada puede salir de su segmento de la URL', () => {
    expect(webLookupUrl('ELF', '../x?y=1#z')).toBe('https://lubconsult.totalenergies.com/ELFSPAIN/plate/XY1Z?configuration=356')
  })
})
