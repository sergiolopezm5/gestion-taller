import { clearAccessToken, getAccessToken } from '@/shared/api/access-token'

/**
 * Sesión caducada (T-0056, D-361): un 401 de una petición autenticada o un `exp` ya pasado
 * borran el token (en memoria) y avisan una sola vez. El `AuthProvider` escucha y deja la app sin sesión;
 * `RequireAuth` guarda la ruta y lleva al login, que enseña el aviso.
 */
export const SESSION_EXPIRED_MESSAGE = 'Tu sesión ha caducado. Vuelve a entrar.'

type Listener = () => void

const listeners = new Set<Listener>()
let notice = false

/**
 * Cierra la sesión del token que se usó, solo si sigue siendo el guardado. Así varios 401 a la vez
 * dan un solo aviso y un 401 tardío del token anterior no cierra una sesión nueva.
 * Devuelve `true` si ha cerrado la sesión.
 */
export function expireSession(sentToken: string | null): boolean {
  if (!sentToken || getAccessToken() !== sentToken) return false
  clearAccessToken()
  notice = true
  listeners.forEach((listener) => listener())
  return true
}

export function onSessionExpired(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** El login enseña el aviso mientras esté marcado; se borra al entrar o al cerrar sesión. */
export function hasSessionExpiredNotice(): boolean {
  return notice
}

export function clearSessionExpiredNotice() {
  notice = false
}
