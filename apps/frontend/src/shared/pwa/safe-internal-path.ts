/**
 * Ruta interna segura para abrir un aviso o volver tras el login (spec §7.1 y §7.4, SEC-39).
 * Módulo puro, sin DOM ni React: lo importan el service worker, el login y `RequireAuth`.
 *
 * Solo deja pasar rutas relativas del propio origen que empiezan por un prefijo de la lista.
 * Cualquier otra cosa (otro origen, `//host`, `\`, esquemas, caracteres de control, rutas fuera
 * de la lista como `/login` o `/settings/*`) devuelve `/`.
 */

export const SAFE_PATH_FALLBACK = '/'

/** `/work-orders/` exige algo detrás; el resto vale tal cual o con más segmentos. */
const ALLOWED_PREFIXES = ['/work-orders/', '/asistente', '/schedule', '/workflow', '/dashboard', '/cuenta/app']

const MAX_LENGTH = 2048
// eslint-disable-next-line no-control-regex -- justo lo que se busca: rechazar caracteres de control.
export const CONTROL_OR_BACKSLASH = /[\u0000-\u001f\u007f\\]/
// Origen ficticio: así la comprobación no depende de `window` ni de `self` y una URL absoluta,
// aunque sea del propio dominio, se rechaza (el servidor solo manda rutas relativas).
const BASE = 'https://app.invalid'

function isAllowedPathname(pathname: string): boolean {
  return ALLOWED_PREFIXES.some((prefix) =>
    prefix.endsWith('/')
      ? pathname.startsWith(prefix) && pathname.length > prefix.length
      : pathname === prefix || pathname.startsWith(`${prefix}/`),
  )
}

export function safeInternalPath(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_LENGTH) return SAFE_PATH_FALLBACK
  if (CONTROL_OR_BACKSLASH.test(value)) return SAFE_PATH_FALLBACK
  if (!value.startsWith('/') || value.startsWith('//')) return SAFE_PATH_FALLBACK

  let url: URL
  try {
    url = new URL(value, BASE)
  } catch {
    return SAFE_PATH_FALLBACK
  }
  if (url.origin !== BASE) return SAFE_PATH_FALLBACK
  if (!isAllowedPathname(url.pathname)) return SAFE_PATH_FALLBACK
  return `${url.pathname}${url.search}`
}
