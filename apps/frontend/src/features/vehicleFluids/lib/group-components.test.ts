import { describe, expect, it } from 'vitest'
import { groupComponents, splitProducts, summarizeProfiles } from '@/features/vehicleFluids/lib/group-components'
import {
  ac,
  auto,
  brake,
  castrolProfile,
  component,
  coolant,
  grease,
  iadaProfile,
  manual,
  oil,
  profile,
  steering,
} from '@/features/vehicleFluids/testing/fixtures'

describe('groupComponents', () => {
  it('ordena: aceite, refrigerante, cajas, frenos, dirección y Otros (AC y grasa)', () => {
    const groups = groupComponents([profile('CASTROL', [grease, steering, brake, auto, manual, ac, coolant, oil])])
    expect(groups.map((g) => g.key)).toEqual([
      'ENGINE_OIL',
      'COOLANT',
      'MANUAL_GEARBOX',
      'AUTO_GEARBOX',
      'BRAKE',
      'POWER_STEERING',
      'OTHERS',
    ])
    expect(groups.at(-1)?.label).toBe('Otros')
    expect(groups.at(-1)?.entries.map((e) => e.component.kind)).toEqual(['GREASE', 'AC'])
  })

  it('no devuelve grupos vacíos ni falla sin perfiles', () => {
    expect(groupComponents([])).toEqual([])
    expect(groupComponents([profile('CASTROL', [coolant])]).map((g) => g.key)).toEqual(['COOLANT'])
  })

  it('el mismo kind de dos fuentes sale dos veces, cada una con su fuente', () => {
    const [group] = groupComponents([castrolProfile, iadaProfile])
    expect(group.key).toBe('ENGINE_OIL')
    expect(group.entries.map((e) => e.source)).toEqual(['CASTROL', 'IADA'])
  })
})

describe('summarizeProfiles', () => {
  it('sin perfiles: null', () => {
    expect(summarizeProfiles([])).toBeNull()
  })

  it('aceite con viscosidad y capacidad decimal en coma', () => {
    expect(summarizeProfiles([castrolProfile])).toBe('Aceite 5W-30 · 4,3 L')
  })

  it('sin aceite: «Perfil guardado»', () => {
    expect(summarizeProfiles([profile('CASTROL', [coolant])])).toBe('Perfil guardado')
  })

  it('sin capacidad numérica usa el texto; sin viscosidad omite la viscosidad', () => {
    const plain = component({ kind: 'ENGINE_OIL', capacityText: 'según manual' })
    expect(summarizeProfiles([profile('IADA', [plain])])).toBe('Aceite · según manual')
  })
})

describe('splitProducts (D-449)', () => {
  it('sin productos: ni recomendado ni alternativas', () => {
    expect(splitProducts([])).toEqual({ recommended: null, alternatives: [] })
  })

  it('sin rol (perfiles antiguos): el primero es el recomendado', () => {
    const products = [{ name: 'A', note: 'Recomendado' }, { name: 'B' }, { name: 'C' }]
    expect(splitProducts(products)).toEqual({ recommended: products[0], alternatives: [products[1], products[2]] })
  })

  it('con rol: manda el RECOMMENDED aunque no sea el primero y las alternativas guardan su orden', () => {
    const products = [
      { name: 'A', role: 'ALTERNATIVE' as const },
      { name: 'B', role: 'RECOMMENDED' as const },
      { name: 'C', role: 'ALTERNATIVE' as const },
    ]
    expect(splitProducts(products)).toEqual({ recommended: products[1], alternatives: [products[0], products[2]] })
  })
})
