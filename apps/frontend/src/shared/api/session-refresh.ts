import { env } from '@/shared/config/env'
import { setAccessToken } from '@/shared/api/access-token'
import { isAppMode } from '@/shared/pwa/display-mode'

/** Cabecera obligatoria en login, refresh y logout: fuerza el preflight (defensa CSRF, T-0064). */
export const CSRF_HEADER = 'X-Requested-With'
export const CSRF_VALUE = 'gestion-taller'

export type RefreshResult =
  | { status: 'ok'; token: string }
  /** El servidor dice que la sesión ya no vale (401): hay que volver a entrar. */
  | { status: 'unauthorized' }
  /** 429, 5xx, 403, red o respuesta ilegible: la sesión puede seguir viva, se reintenta más tarde. */
  | { status: 'transient'; retryAfter?: number }

const LOCK_NAME = 'gestion-taller-refresh'

let inflight: Promise<RefreshResult> | null = null

/**
 * Renueva el token de acceso con la cookie de refresh. Una sola petición en vuelo por pestaña
 * (single-flight) y, entre pestañas, serializada con Web Locks para que la rotación del refresh
 * no se pise. Va con `fetch` directo y no con `httpRequest`: un 401 aquí no debe pasar por el
 * tratamiento de «sesión caducada» ni reintentar (sería un bucle).
 */
export function refreshSession(): Promise<RefreshResult> {
  if (!inflight) {
    inflight = runLocked().finally(() => {
      inflight = null
    })
  }
  return inflight
}

async function runLocked(): Promise<RefreshResult> {
  return withSessionLock(doRefresh)
}

/**
 * Ejecuta `task` con el mismo Web Lock que la renovación y después de la renovación en vuelo de
 * esta pestaña. El logout va aquí (SEC-50): si no, un refresh de otra pestaña podría confirmar un
 * sucesor justo después de revocar la familia, o volver a poner la cookie tras borrarla.
 */
export async function withSessionLock<T>(task: () => Promise<T>): Promise<T> {
  if (inflight) await inflight.catch(() => undefined)
  if (typeof navigator !== 'undefined' && navigator.locks) {
    return await navigator.locks.request(LOCK_NAME, async () => await task())
  }
  return task()
}

async function doRefresh(): Promise<RefreshResult> {
  try {
    const response = await fetch(`${env.apiBaseUrl}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { [CSRF_HEADER]: CSRF_VALUE, 'Content-Type': 'application/json' },
      // La PWA se declara en cada renovación (arranque, vuelta a la app, 401): si el login no la
      // detectó, el servidor sube la sesión a app instalada y nunca la baja (T-0075, D-436).
      body: JSON.stringify({ isApp: isAppMode() }),
    })
    if (response.status === 401) return { status: 'unauthorized' }
    if (!response.ok) return { status: 'transient', retryAfter: parseRetryAfter(response) }
    const payload = (await response.json().catch(() => null)) as { access_token?: unknown } | null
    if (!payload || typeof payload.access_token !== 'string' || !payload.access_token) {
      return { status: 'transient' }
    }
    setAccessToken(payload.access_token)
    return { status: 'ok', token: payload.access_token }
  } catch {
    return { status: 'transient' }
  }
}

function parseRetryAfter(response: Response): number | undefined {
  const seconds = Number(response.headers.get('Retry-After'))
  return Number.isFinite(seconds) && seconds > 0 ? seconds : undefined
}
