import { safeInternalPath } from './safe-internal-path'

/**
 * Mensajes entre el service worker y la app (spec §7.1, SEC-40). Módulo puro.
 * La app solo acepta `NAVIGATE` de su propio SW y vuelve a validar la `url`.
 */

export const NAVIGATE_MESSAGE = 'NAVIGATE'
export const NAVIGATE_ACK_MESSAGE = 'NAVIGATE_ACK'

export type SwMessageMeta = {
  /** `MessageEvent.origin`. */
  origin: string
  /** `scriptURL` del `ServiceWorker` que manda el mensaje (`event.source`), o `null` si no es un SW. */
  sourceScriptUrl: string | null
}

/** ¿Viene del SW de este origen? */
export function isOwnServiceWorkerMessage(meta: SwMessageMeta, expectedOrigin: string): boolean {
  if (!meta.sourceScriptUrl) return false
  if (meta.origin !== '' && meta.origin !== expectedOrigin) return false
  try {
    return new URL(meta.sourceScriptUrl).origin === expectedOrigin
  } catch {
    return false
  }
}

/** Ruta del `NAVIGATE`, ya validada; `null` si el mensaje no es un `NAVIGATE`. */
export function navigateTarget(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null
  const message = data as { type?: unknown; url?: unknown }
  if (message.type !== NAVIGATE_MESSAGE) return null
  return safeInternalPath(message.url)
}
