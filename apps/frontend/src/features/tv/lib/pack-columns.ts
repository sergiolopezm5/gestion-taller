/** Filas de una tabla (llegadas) repartidas en páginas, en orden y sin cortar ninguna. */
export function packRows(heights: Array<{ key: string; height: number }>, pageHeight: number) {
  const pages: string[][] = []
  let current: string[] = []
  let used = 0
  for (const row of heights) {
    if (current.length > 0 && used + row.height > pageHeight) {
      pages.push(current)
      current = []
      used = 0
    }
    current.push(row.key)
    used += row.height
  }
  if (current.length > 0) pages.push(current)
  return pages
}

export type GridItem = { key: string; span: 1 | 2 }
export type GridPlacement = { key: string; column: number; row: number; span: 1 | 2 }

/**
 * Reparte tarjetas en páginas de una rejilla fija de `columns` × `rows`
 * celdas iguales. Una tarjeta con `span: 2` ocupa dos celdas, una encima de
 * otra (una tarjeta alta, para OT con muchos trabajos). Las tarjetas llegan
 * ordenadas por urgencia y van en orden de lectura (filas de izquierda a
 * derecha):
 * - Con un número par de filas, las altas van en parejas de filas (1-2, 3-4),
 *   para que no dejen celdas sueltas debajo.
 * - Si una alta no cabe en lo que queda de la página, se intenta rellenar el
 *   hueco con alguna de las siguientes (como mucho `lookahead`).
 * - Si al final solo quedan celdas sueltas y las tarjetas que faltan caben en
 *   ellas, entran como tarjetas normales (su lista irá por partes) en vez de
 *   abrir una página casi vacía.
 */
export function packGrid(items: GridItem[], options: { columns: number; rows: number; lookahead?: number }): GridPlacement[][] {
  const columns = Math.max(1, options.columns)
  const rows = Math.max(1, options.rows)
  const lookahead = options.lookahead ?? 4
  const queue = items.map((item) => ({ ...item, span: (item.span === 2 && rows >= 2 ? 2 : 1) as 1 | 2 }))
  const pages: GridPlacement[][] = []

  while (queue.length > 0) {
    const used = Array.from({ length: rows }, () => new Array<boolean>(columns).fill(false))
    const page: GridPlacement[] = []
    const findSlot = (span: 1 | 2) => {
      for (let row = 0; row < rows; row++) {
        for (let column = 0; column < columns; column++) {
          if (used[row][column]) continue
          if (span === 1) return { row, column }
          if (rows % 2 === 0 && row % 2 === 1) continue
          if (row + 1 < rows && !used[row + 1][column]) return { row, column }
        }
      }
      return null
    }
    for (;;) {
      let placed = false
      for (let i = 0; i < Math.min(queue.length, 1 + lookahead); i++) {
        const slot = findSlot(queue[i].span)
        if (!slot) continue
        const item = queue.splice(i, 1)[0]
        page.push({ key: item.key, column: slot.column, row: slot.row, span: item.span })
        used[slot.row][slot.column] = true
        if (item.span === 2) used[slot.row + 1][slot.column] = true
        placed = true
        break
      }
      if (queue.length === 0) break
      if (!placed) {
        const free = used.flat().filter((cell) => !cell).length
        if (page.length === 0 || queue.length > free) break
        // Lo que queda cabe en las celdas sueltas: entra como tarjetas normales.
        for (const item of queue.splice(0)) {
          const slot = findSlot(1)!
          page.push({ key: item.key, column: slot.column, row: slot.row, span: 1 })
          used[slot.row][slot.column] = true
        }
        break
      }
    }
    if (page.length === 0) {
      // No debería pasar (una página vacía admite cualquier tarjeta), pero nunca se queda colgado.
      const item = queue.shift()!
      page.push({ key: item.key, column: 0, row: 0, span: 1 })
    }
    pages.push(page)
  }
  return pages
}
