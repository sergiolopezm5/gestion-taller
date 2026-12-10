/** Anchos medidos (px) de la cabecera compacta del móvil. `null` = no se pinta. */
export type CompactHeaderWidths = {
  /** Ancho disponible de la fila. */
  row: number
  status: number
  /** Prioridad solo con la bandera. */
  priorityShort: number
  /** Prioridad con texto; `null` si no es candidata (hay estantería o fecha). */
  priorityLong: number | null
  shelf: number | null
  date: number | null
  tags: number[]
  /** «Nuevo tag»; `null` si no se puede añadir (sin permisos u OT facturada). */
  add: number | null
}

export type CompactHeaderLayout = {
  priorityText: boolean
  /** 0 = sin tags; 1 = en la línea de estado; 2 = en su propia línea (que puede saltar). */
  tagsLine: 0 | 1 | 2
  /** 0 = no cabe sin abrir una línea nueva. */
  addLine: 0 | 1 | 2
}

/** Si no se ha podido medir: tags debajo, sin «Nuevo tag» y prioridad solo con la bandera. */
export function fallbackCompactHeaderLayout(tagCount: number): CompactHeaderLayout {
  return { priorityText: false, tagsLine: tagCount > 0 ? 2 : 0, addLine: 0 }
}

function sumWithGaps(widths: number[], gap: number) {
  return widths.length === 0 ? 0 : widths.reduce((total, width) => total + width, 0) + gap * (widths.length - 1)
}

/** Ancho de la última línea al repartir `widths` en líneas de `row` px (flex-wrap). */
function lastWrappedLineWidth(widths: number[], row: number, gap: number) {
  let line = 0
  for (const width of widths) {
    line = line === 0 ? width : line + gap + width <= row ? line + gap + width : width
  }
  return line
}

/**
 * Reparto de la cabecera compacta del móvil (D-335). Preferencia: tags en la
 * línea de estado > texto de la prioridad > «Nuevo tag».
 *
 * - Sin fecha, los tags suben a la línea de estado si caben todos; si no, o si
 *   hay fecha, van en su propia línea.
 * - La prioridad lleva texto solo sin estantería ni fecha y si cabe tras los tags.
 * - «Nuevo tag» nunca abre una línea: va detrás de los tags (o en la línea de
 *   estado si no hay tags y no hay fecha) solo si cabe en esa línea.
 */
export function computeCompactHeaderLayout(widths: CompactHeaderWidths, gap = 8): CompactHeaderLayout {
  const { row, status, priorityShort, priorityLong, shelf, date, tags, add } = widths
  if (row <= 0) return fallbackCompactHeaderLayout(tags.length)

  const hasDate = date != null
  let used = sumWithGaps([status, priorityShort, ...(shelf != null ? [shelf] : []), ...(date != null ? [date] : [])], gap)
  const fits = (extra: number) => used + extra <= row

  let tagsLine: CompactHeaderLayout['tagsLine'] = 0
  if (tags.length > 0) {
    const tagsWidth = sumWithGaps(tags, gap)
    if (!hasDate && fits(gap + tagsWidth)) {
      tagsLine = 1
      used += gap + tagsWidth
    } else {
      tagsLine = 2
    }
  }

  let priorityText = false
  if (priorityLong != null && priorityLong > priorityShort && fits(priorityLong - priorityShort)) {
    priorityText = true
    used += priorityLong - priorityShort
  }

  let addLine: CompactHeaderLayout['addLine'] = 0
  if (add != null) {
    if (tagsLine === 2) {
      if (lastWrappedLineWidth(tags, row, gap) + gap + add <= row) addLine = 2
    } else if (!hasDate && fits(gap + add)) {
      addLine = 1
    }
  }

  return { priorityText, tagsLine, addLine }
}
