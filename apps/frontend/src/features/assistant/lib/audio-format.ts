/** Duración máxima de una grabación (el backend también limita el audio a 2 MB). */
export const MAX_RECORDING_SECONDS = 60

/** Bitrate de la voz: con 32 kbps, 60 s caben de sobra en el límite de 2 MB. */
export const RECORDER_BITS_PER_SECOND = 32_000

/** Orden de preferencia: Chrome/Edge/Android, Safari, Firefox y, al final, webm sin códec. */
export const RECORDER_MIME_CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/mp4',
  'audio/ogg;codecs=opus',
  'audio/webm',
] as const

/**
 * Primer tipo de la lista que acepta el navegador, o `null` si no soporta ninguno.
 * Recibe `MediaRecorder.isTypeSupported` como parámetro para poder probarlo sin DOM.
 */
export function pickRecorderMimeType(isTypeSupported: (mimeType: string) => boolean): string | null {
  for (const candidate of RECORDER_MIME_CANDIDATES) {
    if (isTypeSupported(candidate)) return candidate
  }
  return null
}

/** Extensión del fichero según el tipo (con o sin parámetros): `audio/webm;codecs=opus` → `webm`. */
export function audioFileExtension(mimeType: string): string {
  const base = mimeType.split(';')[0]?.trim().toLowerCase() ?? ''
  switch (base) {
    case 'audio/webm':
      return 'webm'
    case 'audio/mp4':
    case 'audio/x-m4a':
    case 'audio/m4a':
      return 'm4a'
    case 'audio/ogg':
      return 'ogg'
    case 'audio/wav':
    case 'audio/x-wav':
      return 'wav'
    case 'audio/mpeg':
      return 'mp3'
    default:
      return 'webm'
  }
}

/** Nombre del fichero que se sube (el servidor valida el tipo y la firma, no el nombre). */
export function audioFileName(mimeType: string): string {
  return `audio.${audioFileExtension(mimeType)}`
}

/** Segundos que quedan (redondeados hacia arriba, nunca negativos) para el contador visible. */
export function remainingSeconds(elapsedMs: number, maxSeconds: number = MAX_RECORDING_SECONDS): number {
  return Math.max(0, Math.ceil(maxSeconds - elapsedMs / 1000))
}

/** `m:ss` para el contador. */
export function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  const minutes = Math.floor(safe / 60)
  const rest = safe % 60
  return `${minutes}:${rest < 10 ? '0' : ''}${rest}`
}
