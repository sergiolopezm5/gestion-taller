import { describe, expect, it } from 'vitest'
import {
  blocksByKind,
  groupComponents,
  sharedInfo,
  splitProducts,
  summarizeProfiles,
} from '@/features/vehicleFluids/lib/group-components'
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

describe('orden de proveedores y bloque común (T-0085)', () => {
  const oilOf = (over: Partial<Parameters<typeof component>[0]> = {}) => component({ kind: 'ENGINE_OIL', ...over })
  const coolantOf = (over: Partial<Parameters<typeof component>[0]> = {}) => component({ kind: 'COOLANT', ...over })

  it('aceite Castrol → TotalEnergies → IADA y refrigerante IADA → Castrol → TotalEnergies', () => {
    const groups = groupComponents([
      profile('IADA', [oilOf(), coolantOf()]),
      profile('TOTALENERGIES', [oilOf(), coolantOf()]),
      profile('CASTROL', [oilOf(), coolantOf()]),
    ])
    const order = (key: string) => groups.find((g) => g.key === key)?.entries.map((e) => e.source)
    expect(order('ENGINE_OIL')).toEqual(['CASTROL', 'TOTALENERGIES', 'IADA'])
    expect(order('COOLANT')).toEqual(['IADA', 'CASTROL', 'TOTALENERGIES'])
  })

  it('sharedInfo: cada dato del primero que lo da, motor de «Código:» y notas sin repetir', () => {
    const [group] = groupComponents([
      profile('CASTROL', [oilOf({ capacityText: ' ', notes: ['Código: OM642', 'Con filtro'] })]),
      profile('IADA', [oilOf({ capacityText: '8 L', interval: '25000 km', notes: ['código: OTRO', 'Con filtro', 'Uso: Flexible'] })]),
    ])
    expect(sharedInfo(group.entries)).toEqual({
      capacity: '8 L',
      interval: '25000 km',
      engineCode: 'OM642',
      notes: ['Con filtro', 'Uso: Flexible'],
    })
  })

  it('sharedInfo sin datos: todo vacío', () => {
    const [group] = groupComponents([profile('CASTROL', [oilOf()])])
    expect(sharedInfo(group.entries)).toEqual({ capacity: null, interval: null, engineCode: null, notes: [] })
  })

  it('blocksByKind: un bloque en los habituales y uno por tipo en «Otros»', () => {
    const groups = groupComponents([profile('CASTROL', [grease, ac]), profile('IADA', [component({ kind: 'GREASE', label: 'Grasa' })])])
    const others = groups.find((g) => g.key === 'OTHERS')
    expect(others && blocksByKind(others).map((b) => [b.kind, b.entries.length])).toEqual([
      ['GREASE', 2],
      ['AC', 1],
    ])
  })
})
