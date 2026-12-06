/**
 * Resincronización al arrancar con sesión (D-265, spec §4.4). El SW no gestiona
 * `pushsubscriptionchange` (no tiene el JWT), así que lo hace la app cada vez que arranca.
 */

export type ResyncAction = 'none' | 'resend' | 'resubscribe'

export type ResyncEnv = {
  serverEnabled: boolean
  /** Clave VAPID pública que da `GET /push/config` (base64url). */
  serverKey: string | null
  permission: NotificationPermission
  hasSubscription: boolean
  /** `subscription.options.applicationServerKey`; `null` si el navegador no la expone. */
  subscriptionKey: ArrayBuffer | null
}

/** base64url → bytes. `null` si no es base64url válido. */
export function base64UrlToBytes(value: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(value)) return null
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
  try {
    const binary = atob(padded)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
    return bytes
  } catch {
    return null
  }
}

export function sameKey(a: ArrayBuffer, b: Uint8Array): boolean {
  const left = new Uint8Array(a)
  if (left.length !== b.length) return false
  return left.every((byte, i) => byte === b[i])
}

/**
 * Sin permiso concedido, sin push en el servidor o sin suscripción: nada (ni se pide permiso).
 * Con suscripción: se reenvía (upsert), salvo que la clave VAPID haya cambiado: entonces se da
 * de baja y se vuelve a suscribir.
 */
export function resyncAction(env: ResyncEnv): ResyncAction {
  if (!env.serverEnabled || !env.serverKey) return 'none'
  if (env.permission !== 'granted' || !env.hasSubscription) return 'none'
  if (!env.subscriptionKey) return 'resend'
  const serverKey = base64UrlToBytes(env.serverKey)
  if (!serverKey) return 'none'
  return sameKey(env.subscriptionKey, serverKey) ? 'resend' : 'resubscribe'
}
