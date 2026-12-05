/** Mensajes para los fallos del micrófono y del dictado. Funciones puras (sin DOM). */

export const MSG_MIC_DENIED =
  'No hay permiso para usar el micrófono. Actívalo en los ajustes del navegador para este sitio o escribe la orden.'
export const MSG_MIC_BUSY = 'El micrófono está en uso por otra aplicación. Ciérrala e inténtalo de nuevo o escribe la orden.'
export const MSG_MIC_MISSING = 'No se encuentra ningún micrófono. Conéctalo o escribe la orden.'
export const MSG_MIC_UNSUPPORTED = 'Este navegador no puede grabar audio. Escribe la orden.'
export const MSG_MIC_EMPTY = 'No se ha grabado nada. Inténtalo de nuevo o escribe la orden.'
export const MSG_DICTATION_EMPTY = 'No he oído nada. Inténtalo de nuevo o escríbelo.'
export const MSG_MIC_GENERIC = 'No se pudo usar el micrófono. Inténtalo de nuevo o escribe la orden.'

/** `DOMException.name` de `getUserMedia` / `MediaRecorder` → mensaje. */
export function recorderErrorMessage(errorName: string | null | undefined): string {
  switch (errorName) {
    case 'NotAllowedError':
    case 'SecurityError':
    case 'PermissionDeniedError':
      return MSG_MIC_DENIED
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return MSG_MIC_BUSY
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return MSG_MIC_MISSING
    case 'NotSupportedError':
      return MSG_MIC_UNSUPPORTED
    default:
      return MSG_MIC_GENERIC
  }
}

/** `SpeechRecognitionErrorEvent.error` → mensaje. */
export function dictationErrorMessage(code: string | null | undefined): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return MSG_MIC_DENIED
    case 'audio-capture':
      return MSG_MIC_MISSING
    case 'no-speech':
      return 'No se ha oído nada. Pulsa el micrófono y vuelve a hablar, o escribe la orden.'
    case 'network':
      return 'El dictado necesita conexión a internet. Comprueba la red o escribe la orden.'
    case 'language-not-supported':
      return 'Este navegador no puede dictar en español. Escribe la orden.'
    default:
      return 'El dictado se ha interrumpido. Inténtalo de nuevo o escribe la orden.'
  }
}
