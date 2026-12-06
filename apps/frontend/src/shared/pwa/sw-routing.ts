/**
 * Qué intercepta el service worker (D-255). Módulo puro: lo importa `src/sw.ts` y lo prueba Vitest.
 * El SW solo toca navegaciones (con `offline.html` de respaldo) y los estáticos del precache.
 * `/api/*` (también `/api/public/*` y `/api/display/*`) y `/tv/*` quedan para el navegador.
 */
export const NAVIGATION_DENYLIST: RegExp[] = [/^\/api\//, /^\/tv\//]

export const OFFLINE_FALLBACK_URL = 'offline.html'

/** ¿La navegación a esta ruta pasa por el SW (red primero, `offline.html` si falla)? */
export function shouldHandleNavigation(request: { mode: string }, pathname: string): boolean {
  if (request.mode !== 'navigate') return false
  return !NAVIGATION_DENYLIST.some((pattern) => pattern.test(pathname))
}
