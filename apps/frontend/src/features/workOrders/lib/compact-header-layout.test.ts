import { describe, expect, it } from 'vitest'
import { computeCompactHeaderLayout, type CompactHeaderWidths } from './compact-header-layout'

// Móvil de 360 px: fila de 336 px. Estado 100, prioridad 40 (bandera) / 100 (con texto).
const base: CompactHeaderWidths = {
  row: 336,
  status: 100,
  priorityShort: 40,
  priorityLong: null,
  shelf: null,
  date: null,
  tags: [],
  add: 110,
}

describe('computeCompactHeaderLayout · estado y prioridad', () => {
  it('tags y «Nuevo tag» en la línea de estado si caben', () => {
    // 100 + 8 + 40 + 8 + 50 = 206; + 8 + 110 = 324 ≤ 336
    expect(computeCompactHeaderLayout({ ...base, tags: [50] })).toEqual({ priorityText: false, tagsLine: 1, addLine: 1 })
  })

  it('tags en la línea de estado; «Nuevo tag» no cabe y no abre línea', () => {
    expect(computeCompactHeaderLayout({ ...base, tags: [60, 60] })).toEqual({ priorityText: false, tagsLine: 1, addLine: 0 })
  })

  it('tags que no caben bajan juntos; «Nuevo tag» detrás si cabe en esa línea', () => {
    expect(computeCompactHeaderLayout({ ...base, tags: [120, 80] })).toEqual({ priorityText: false, tagsLine: 2, addLine: 2 })
  })

  it('tags abajo y «Nuevo tag» sin sitio en su última línea', () => {
    expect(computeCompactHeaderLayout({ ...base, tags: [150, 150] })).toEqual({ priorityText: false, tagsLine: 2, addLine: 0 })
  })

  it('sin tags: «Nuevo tag» en la línea de estado si cabe; si no, no sale', () => {
    expect(computeCompactHeaderLayout(base)).toEqual({ priorityText: false, tagsLine: 0, addLine: 1 })
    expect(computeCompactHeaderLayout({ ...base, status: 200 })).toEqual({ priorityText: false, tagsLine: 0, addLine: 0 })
  })
})

describe('computeCompactHeaderLayout · con estantería', () => {
  const withShelf = { ...base, shelf: 60 }

  it('tags arriba si caben y «Nuevo tag» si también cabe', () => {
    expect(computeCompactHeaderLayout({ ...withShelf, tags: [50] })).toEqual({ priorityText: false, tagsLine: 1, addLine: 0 })
    expect(computeCompactHeaderLayout({ ...withShelf, tags: [50], add: 40 })).toEqual({ priorityText: false, tagsLine: 1, addLine: 1 })
  })

  it('tags que no caben bajan; «Nuevo tag» detrás si cabe', () => {
    expect(computeCompactHeaderLayout({ ...withShelf, tags: [150] })).toEqual({ priorityText: false, tagsLine: 2, addLine: 2 })
  })
})

describe('computeCompactHeaderLayout · con fecha', () => {
  const full = { ...base, shelf: 60, date: 60 }

  it('los tags van siempre abajo aunque quepan arriba, con «Nuevo tag» si cabe', () => {
    expect(computeCompactHeaderLayout({ ...base, date: 20, tags: [30] })).toEqual({ priorityText: false, tagsLine: 2, addLine: 2 })
    expect(computeCompactHeaderLayout({ ...full, tags: [300] })).toEqual({ priorityText: false, tagsLine: 2, addLine: 0 })
  })

  it('sin tags no hay «Nuevo tag»', () => {
    expect(computeCompactHeaderLayout({ ...base, date: 20 })).toEqual({ priorityText: false, tagsLine: 0, addLine: 0 })
  })
})

describe('computeCompactHeaderLayout · texto de la prioridad', () => {
  const candidate = { ...base, priorityLong: 100 }

  it('con texto si cabe, antes que «Nuevo tag»', () => {
    // 100 + 8 + 100 = 208; + 8 + 110 = 326 ≤ 336
    expect(computeCompactHeaderLayout(candidate)).toEqual({ priorityText: true, tagsLine: 0, addLine: 1 })
    expect(computeCompactHeaderLayout({ ...candidate, add: 130 })).toEqual({ priorityText: true, tagsLine: 0, addLine: 0 })
  })

  it('los tags ganan: si el texto les quita el sitio, la prioridad se queda con la bandera', () => {
    // Con bandera: 148 + 8 + 150 = 306 ≤ 336; con texto: 366 > 336
    expect(computeCompactHeaderLayout({ ...candidate, tags: [150] })).toEqual({ priorityText: false, tagsLine: 1, addLine: 0 })
  })

  it('con tags y sitio de sobra, texto y tags juntos', () => {
    expect(computeCompactHeaderLayout({ ...candidate, tags: [40], add: 300 })).toEqual({ priorityText: true, tagsLine: 1, addLine: 0 })
  })
})

describe('computeCompactHeaderLayout · casos límite', () => {
  it('tags en varias líneas: «Nuevo tag» mira la última', () => {
    // Líneas: [200] [200, 100]=308 → +8+20 = 336 cabe; +8+30 no
    expect(computeCompactHeaderLayout({ ...base, date: 10, tags: [200, 200, 100], add: 20 }).addLine).toBe(2)
    expect(computeCompactHeaderLayout({ ...base, date: 10, tags: [200, 200, 100], add: 30 }).addLine).toBe(0)
  })

  it('sin permiso para añadir, nunca hay «Nuevo tag»', () => {
    expect(computeCompactHeaderLayout({ ...base, add: null }).addLine).toBe(0)
  })

  it('sin medida (ancho 0), tags abajo y nada más', () => {
    expect(computeCompactHeaderLayout({ ...base, row: 0, tags: [10] })).toEqual({ priorityText: false, tagsLine: 2, addLine: 0 })
  })
})
