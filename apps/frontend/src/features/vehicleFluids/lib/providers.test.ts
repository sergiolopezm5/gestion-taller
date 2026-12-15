import { describe, expect, it } from 'vitest'
import { configuredSources, consultedBySource, providerPrivacyNote } from '@/features/vehicleFluids/lib/providers'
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
