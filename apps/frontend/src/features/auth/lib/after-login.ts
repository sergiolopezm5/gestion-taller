import { safeInternalPath } from '@/shared/pwa/safe-internal-path'

/**
 * Volver tras el login a la pantalla que se pidió (spec §7.4, SEC-39): `RequireAuth` la guarda al
 * mandar a `/login` y el login navega a ella con el router. Siempre pasa por `safeInternalPath`.
 */
export const AFTER_LOGIN_KEY = 'gestion_taller_after_login'
export const DEFAULT_AFTER_LOGIN = '/dashboard'

type SessionLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function session(): SessionLike | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage
  } catch {
    return null
  }
}

let pausedByLogout = false

/**
 * Tras «Cerrar sesión» la app vuelve al login desde la pantalla en la que estaba: esa no se
 * guarda (en un móvil compartido, el siguiente usuario empieza en el panel). Queda en pausa
 * hasta el siguiente inicio de sesión (sin avisos tras la baja, no hay otra vuelta que guardar).
 */
export function forgetAfterLoginOnLogout(storage: SessionLike | null = session()) {
  clearAfterLogin(storage)
  pausedByLogout = true
}

/** Guarda la ruta pedida si es de la lista; si no, borra la anterior. */
export function rememberAfterLogin(path: string, storage: SessionLike | null = session()) {
  if (pausedByLogout || !storage) return
  const safe = safeInternalPath(path)
  try {
    if (safe === '/') storage.removeItem(AFTER_LOGIN_KEY)
    else storage.setItem(AFTER_LOGIN_KEY, safe)
  } catch {
    // Almacenamiento no disponible: se vuelve al panel.
  }
}

/** Ruta a la que ir tras entrar (sin borrarla). */
export function afterLoginTarget(storage: SessionLike | null = session()): string {
  let stored: string | null = null
  try {
    stored = storage?.getItem(AFTER_LOGIN_KEY) ?? null
  } catch {
    stored = null
  }
  const safe = safeInternalPath(stored)
  return safe === '/' ? DEFAULT_AFTER_LOGIN : safe
}

export function clearAfterLogin(storage: SessionLike | null = session()) {
  pausedByLogout = false
  try {
    storage?.removeItem(AFTER_LOGIN_KEY)
  } catch {
    // Nada que hacer.
  }
}
