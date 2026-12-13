/**
 * Token de acceso (T-0064): solo en memoria de esta pestaña. Nunca en localStorage, sessionStorage,
 * IndexedDB, service worker ni BroadcastChannel: un XSS no se lo lleva y al recargar se renueva
 * con la cookie httpOnly del refresh.
 */
const LEGACY_TOKEN_KEY = 'gestion_taller_token'

let accessToken: string | null = null
const listeners = new Set<() => void>()

/** Versiones anteriores lo guardaban en localStorage: se borra (cada dispositivo entra una vez). */
export function purgeLegacyToken() {
  try {
    localStorage.removeItem(LEGACY_TOKEN_KEY)
  } catch {
    // Almacenamiento no disponible: nada que borrar.
  }
}
purgeLegacyToken()

export function getAccessToken(): string | null {
  return accessToken
}

export function setAccessToken(token: string) {
  if (accessToken === token) return
  accessToken = token
  listeners.forEach((listener) => listener())
}

export function clearAccessToken() {
  if (accessToken === null) return
  accessToken = null
  listeners.forEach((listener) => listener())
}

export function subscribeAccessToken(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
