/**
 * Dado el orden anterior y el nuevo de una lista tras arrastrar una fila, devuelve de dónde a
 * dónde se movió (`null` si no cambió o si el nuevo orden no es un solo movimiento).
 */
export function findMovedIndexes(oldIds: string[], newIds: string[]): { from: number; to: number } | null {
  if (oldIds.length !== newIds.length) return null
  const first = oldIds.findIndex((id, index) => id !== newIds[index])
  if (first < 0) return null

  const candidates = [
    { from: first, to: newIds.indexOf(oldIds[first]) },
    { from: oldIds.indexOf(newIds[first]), to: first },
  ]
  for (const { from, to } of candidates) {
    if (from < 0 || to < 0) continue
    const next = [...oldIds]
    const [item] = next.splice(from, 1)
    next.splice(to, 0, item)
    if (next.every((id, index) => id === newIds[index])) return { from, to }
  }
  return null
}
