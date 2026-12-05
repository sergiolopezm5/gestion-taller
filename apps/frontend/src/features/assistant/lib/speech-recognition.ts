/** Tipos mínimos de Web Speech (TypeScript no los incluye de forma estable). */

export interface SpeechAlternativeLike {
  transcript: string
}

export interface SpeechResultLike {
  isFinal: boolean
  length: number
  [index: number]: SpeechAlternativeLike
}

export interface SpeechResultsLike {
  length: number
  [index: number]: SpeechResultLike
}

export interface SpeechResultEventLike {
  resultIndex: number
  results: SpeechResultsLike
}

export interface SpeechErrorEventLike {
  error: string
}

export interface SpeechRecognitionLike {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  processLocally?: boolean
  onresult: ((event: SpeechResultEventLike) => void) | null
  onerror: ((event: SpeechErrorEventLike) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

export type SpeechRecognitionCtor = (new () => SpeechRecognitionLike) & {
  /** Chrome 139+: disponibilidad del dictado en el dispositivo. No existe en Safari. */
  available?: (options: { langs: string[]; processLocally: boolean }) => Promise<string>
}

/**
 * Dictar en el dispositivo solo si el paquete de idioma ya está instalado: con `downloadable`
 * u otro estado, `processLocally = true` hace fallar el dictado (`language-not-supported`).
 */
export function shouldProcessLocally(availability: string | null | undefined): boolean {
  return availability === 'available'
}

export interface SpeechHost {
  SpeechRecognition?: SpeechRecognitionCtor
  webkitSpeechRecognition?: SpeechRecognitionCtor
}

/** Constructor de Web Speech del navegador, o `null` (Firefox y similares). */
export function getSpeechRecognitionCtor(host: SpeechHost | null | undefined): SpeechRecognitionCtor | null {
  if (!host) return null
  return host.SpeechRecognition ?? host.webkitSpeechRecognition ?? null
}

/**
 * Junta los resultados de un evento: lo definitivo y lo provisional por separado.
 * `startFrom` es `event.resultIndex` (solo cambian los resultados desde ahí).
 */
export function collectTranscript(results: SpeechResultsLike): { finalText: string; interimText: string } {
  let finalText = ''
  let interimText = ''
  for (let i = 0; i < results.length; i += 1) {
    const result = results[i]
    const piece = result[0]?.transcript ?? ''
    if (result.isFinal) finalText += piece
    else interimText += piece
  }
  return { finalText: finalText.trim(), interimText: interimText.trim() }
}

/** Une el texto que ya había con lo dictado, con un solo espacio de separación. */
export function joinSpoken(...parts: string[]): string {
  return parts
    .map((part) => part.trim())
    .filter(Boolean)
    .join(' ')
}

/**
 * Qué hacer al parar el dictado (D-224): enviar el texto final, o avisar de que no se oyó nada
 * (no se reconoció nada nuevo sobre lo que ya había escrito, o queda vacío).
 */
export function dictationOutcome(base: string, latest: string): { send: true; text: string } | { send: false } {
  const text = latest.trim()
  if (!text || text === base.trim()) return { send: false }
  return { send: true, text }
}
