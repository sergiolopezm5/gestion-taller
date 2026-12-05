import type { DraftAction, DraftEntity } from '@/features/assistant/model/types'

export type TranscriptSegment =
  | { type: 'text'; text: string; start: number }
  | { type: 'entity'; text: string; start: number; entity: DraftEntity; action: DraftAction }

function validRange(entity: DraftEntity, length: number): entity is DraftEntity & { start: number; end: number } {
  const { start, end } = entity
  return (
    entity.source === 'SAID' &&
    Number.isInteger(start) &&
    Number.isInteger(end) &&
    start !== null &&
    end !== null &&
    start >= 0 &&
    end > start &&
    end <= length
  )
}

/**
 * Trocea la frase en texto y datos marcados. Solo cuentan los datos `SAID` con una posición válida
 * dentro de la frase. El mismo trozo en varias acciones (la matrícula de dos acciones, D-098) se
 * marca una sola vez, con la primera; lo que se pisa con un trozo ya marcado se descarta.
 * El texto de cada dato es el original de la frase (`transcript.slice`), no su valor actual.
 */
export function segmentTranscript(transcript: string, actions: ReadonlyArray<DraftAction>): TranscriptSegment[] {
  const text = transcript ?? ''
  if (!text) return []

  const candidates: Array<{ start: number; end: number; entity: DraftEntity; action: DraftAction }> = []
  for (const action of actions) {
    for (const entity of action.entities ?? []) {
      if (validRange(entity, text.length)) candidates.push({ start: entity.start, end: entity.end, entity, action })
    }
  }
  // Por posición; a igualdad, el primero que llegó (sort estable).
  candidates.sort((a, b) => a.start - b.start)

  const kept: typeof candidates = []
  for (const candidate of candidates) {
    const previous = kept[kept.length - 1]
    if (previous && candidate.start < previous.end) continue
    kept.push(candidate)
  }

  const segments: TranscriptSegment[] = []
  let cursor = 0
  for (const item of kept) {
    if (item.start > cursor) segments.push({ type: 'text', text: text.slice(cursor, item.start), start: cursor })
    segments.push({ type: 'entity', text: text.slice(item.start, item.end), start: item.start, entity: item.entity, action: item.action })
    cursor = item.end
  }
  if (cursor < text.length) segments.push({ type: 'text', text: text.slice(cursor), start: cursor })
  return segments
}
