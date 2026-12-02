export interface AssistantErrorInfo {
  /** Estado HTTP; `null` = sin respuesta (red caída, CORS, etc.). */
  status: number | null
  /** Mensaje del cuerpo de la respuesta, si lo hay. */
  message?: string | null
  /** Segundos de espera del 429 (viene en el cuerpo). */
  retryAfterSeconds?: number | null
}

export const MSG_NETWORK = 'No se pudo conectar con el servidor. Revisa la conexión e inténtalo de nuevo.'
export const MSG_GENERIC = 'El asistente no ha podido completar la petición. Inténtalo de nuevo.'
export const MSG_DISABLED = 'El asistente está desactivado.'
export const MSG_TOO_LARGE = 'La grabación es demasiado larga (máx. 60 s).'
export const MSG_UNSUPPORTED_AUDIO = 'Este navegador graba en un formato que el proveedor no admite. Escribe la orden.'
export const MSG_CONFLICT = 'Otra persona está aplicando este borrador. Recárgalo e inténtalo de nuevo.'

/** Los mensajes del backend están en español, pero los de validación (400) pueden venir en inglés. */
function looksSpanish(text: string): boolean {
  return /[áéíóúñ¿¡]|\b(el|la|los|las|un|una|no|hay|de|del|para|tu|se|que|con)\b/i.test(text)
}

function cleanMessage(message: string | null | undefined): string | null {
  const text = message?.trim()
  return text ? text : null
}

/** Mensaje accionable en español para un fallo de la API del asistente. */
export function describeAssistantError(info: AssistantErrorInfo): string {
  const message = cleanMessage(info.message)
  const { status } = info
  if (status === null || status === 0) return MSG_NETWORK

  if (status === 429) {
    const wait = info.retryAfterSeconds
    if (typeof wait === 'number' && wait > 0 && wait <= 120) {
      return `El asistente está ocupado. Espera ${Math.ceil(wait)} s y vuelve a intentarlo.`
    }
    // Límites diarios: el tiempo de espera no es útil, vale el motivo del servidor.
    return message ?? 'Has alcanzado el límite del asistente. Inténtalo más tarde.'
  }
  // Solo se muestra el texto del servidor si está en español ("Forbidden resource" o el 413 de body-parser no).
  const spanish = message && looksSpanish(message) ? message : null
  if (status === 413) return spanish ?? MSG_TOO_LARGE
  if (status === 415) return spanish ?? MSG_UNSUPPORTED_AUDIO
  if (status === 409) return spanish ?? MSG_CONFLICT
  if (status === 403) return spanish ?? MSG_DISABLED
  if (status === 404) return 'El borrador ya no existe. Empieza de nuevo.'
  if (status >= 500) return message && looksSpanish(message) ? message : MSG_GENERIC
  return message && looksSpanish(message) ? message : MSG_GENERIC
}

function readRetryAfter(payload: unknown): number | null {
  if (!payload || typeof payload !== 'object') return null
  const value = (payload as Record<string, unknown>).retryAfterSeconds
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/** Convierte cualquier error (ApiError, fallo de red, otro) en el mensaje para el usuario. */
export function assistantErrorMessage(error: unknown): string {
  if (error && typeof error === 'object' && typeof (error as { status?: unknown }).status === 'number') {
    const apiError = error as { status: number; message?: string; payload?: unknown }
    const payloadMessage =
      apiError.payload && typeof apiError.payload === 'object'
        ? (apiError.payload as Record<string, unknown>).message
        : null
    return describeAssistantError({
      status: apiError.status,
      message: typeof payloadMessage === 'string' ? payloadMessage : apiError.message,
      retryAfterSeconds: readRetryAfter(apiError.payload),
    })
  }
  return describeAssistantError({ status: null })
}
