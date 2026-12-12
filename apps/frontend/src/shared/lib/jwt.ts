/**
 * Lectura del payload del JWT en el cliente (sin verificar la firma: eso lo hace el servidor).
 * Solo para la interfaz: iniciales del usuario y saber si el `exp` ya pasó (T-0056).
 */
export function decodeJwtPayload(token: string | null): Record<string, unknown> | null {
  if (!token) return null

  const parts = token.split('.')
  if (parts.length < 2) return null

  try {
    const payload = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const decoded = JSON.parse(atob(payload)) as unknown
    return decoded && typeof decoded === 'object' ? (decoded as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/**
 * `true` solo si el token trae `exp` y ya pasó. Sin `exp` o ilegible: `false`, que decida el
 * servidor (con un 401 se cierra igual la sesión).
 */
export function isTokenExpired(token: string | null, now: number = Date.now()): boolean {
  const exp = decodeJwtPayload(token)?.exp
  if (typeof exp !== 'number' || !Number.isFinite(exp)) return false
  return exp * 1000 <= now
}
