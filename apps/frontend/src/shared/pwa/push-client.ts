import { ApiError } from '@/shared/api/http-client'
import { getAccessToken } from '@/shared/api/access-token'
import { deletePushSubscription, postPushSubscription, type PushConfig, type PushSubscriptionBody } from './push-api'
import { base64UrlToBytes, resyncAction, sameKey } from './push-sync'

/**
 * Avisos push en el navegador (T-0038, spec §4.4 y §6.7): suscribir, dar de baja y resincronizar.
 * El `endpoint` solo viaja al propio servidor; nunca se muestra ni se registra en logs.
 */

const LOGOUT_DELETE_TIMEOUT_MS = 3000
const READY_TIMEOUT_MS = 5000

type PushManagerLike = Pick<PushManager, 'getSubscription' | 'subscribe'>
type SubscriptionLike = Pick<PushSubscription, 'endpoint' | 'unsubscribe' | 'toJSON'> & {
  options?: { applicationServerKey: ArrayBuffer | null }
}

export function hasPushSupport(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  )
}

export function notificationPermission(): NotificationPermission {
  return typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'default'
}

/** Registro del SW sin esperar (no lo hay en desarrollo: solo se registra en producción). */
export async function getPushRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null
  try {
    const registration = await navigator.serviceWorker.getRegistration('/')
    return registration && 'pushManager' in registration ? registration : null
  } catch {
    return null
  }
}

/** Registro con un SW activo (lo exige `pushManager.subscribe`). */
async function activeRegistration(): Promise<ServiceWorkerRegistration> {
  const registration = await getPushRegistration()
  if (!registration) throw new Error('La app no ha terminado de cargar. Recarga la página e inténtalo de nuevo.')
  if (registration.active) return registration
  const ready = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), READY_TIMEOUT_MS)),
  ])
  if (!ready) throw new Error('La app no ha terminado de cargar. Recarga la página e inténtalo de nuevo.')
  return ready
}

export async function getCurrentSubscription(): Promise<PushSubscription | null> {
  const registration = await getPushRegistration()
  if (!registration) return null
  try {
    return await registration.pushManager.getSubscription()
  } catch {
    return null
  }
}

/** sha256 en hex del endpoint, para que el servidor marque «Este dispositivo». */
export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function subscriptionBody(subscription: SubscriptionLike): PushSubscriptionBody {
  const json = subscription.toJSON()
  const p256dh = json.keys?.p256dh
  const auth = json.keys?.auth
  if (!json.endpoint || !p256dh || !auth) throw new Error('El navegador no ha dado una suscripción válida.')
  return { endpoint: json.endpoint, keys: { p256dh, auth } }
}

function serverKeyBytes(vapidPublicKey: string): Uint8Array<ArrayBuffer> {
  const bytes = base64UrlToBytes(vapidPublicKey)
  if (!bytes) throw new Error('La configuración de avisos del servidor no es válida.')
  return bytes as Uint8Array<ArrayBuffer>
}

/**
 * Envía la suscripción al servidor (upsert). Un 409 (el endpoint es de otro usuario con otras
 * claves, D-270) → se da de baja en el navegador y se pide una nueva, una sola vez.
 */
export async function registerSubscription(
  pushManager: PushManagerLike,
  applicationServerKey: Uint8Array<ArrayBuffer>,
  post: (body: PushSubscriptionBody) => Promise<unknown>,
  existing: SubscriptionLike | null = null,
): Promise<void> {
  const subscription =
    existing ?? (await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey }))
  try {
    await post(subscriptionBody(subscription))
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 409) throw error
    await subscription.unsubscribe().catch(() => false)
    const fresh = await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })
    await post(subscriptionBody(fresh))
  }
}

function subscriptionKeyOf(subscription: SubscriptionLike): ArrayBuffer | null {
  return subscription.options?.applicationServerKey ?? null
}

/**
 * «Activar avisos». Se llama desde el clic: `requestPermission()` va lo primero, sin nada que
 * esperar antes (iOS exige el gesto). La clave sale siempre de `GET /push/config`.
 */
export async function enablePush(config: PushConfig): Promise<NotificationPermission> {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return permission
  if (!config.enabled || !config.vapidPublicKey) throw new Error('Los avisos no están disponibles en este servidor.')
  const key = serverKeyBytes(config.vapidPublicKey)
  const registration = await activeRegistration()
  let existing: PushSubscription | null = await registration.pushManager.getSubscription()
  if (existing) {
    const current = subscriptionKeyOf(existing)
    if (current && !sameKey(current, key)) {
      await existing.unsubscribe().catch(() => false)
      existing = null
    }
  }
  await registerSubscription(registration.pushManager, key, postPushSubscription, existing)
  return permission
}

/**
 * Al arrancar con sesión (D-265): reenvía la suscripción o, si cambió la clave VAPID, se da de
 * baja y se vuelve a suscribir. Sin permiso, sin push en el servidor o sin suscripción: nada.
 */
export async function resyncPushSubscription(config: PushConfig): Promise<void> {
  if (!hasPushSupport()) return
  const permission = notificationPermission()
  if (permission !== 'granted' || !config.enabled || !config.vapidPublicKey) return
  const registration = await getPushRegistration()
  if (!registration) return
  const subscription = await registration.pushManager.getSubscription().catch(() => null)
  const action = resyncAction({
    serverEnabled: config.enabled,
    serverKey: config.vapidPublicKey,
    permission,
    hasSubscription: subscription !== null,
    subscriptionKey: subscription ? subscriptionKeyOf(subscription) : null,
  })
  if (action === 'none' || !subscription) return
  const key = serverKeyBytes(config.vapidPublicKey)
  if (action === 'resend') {
    await registerSubscription(registration.pushManager, key, postPushSubscription, subscription)
    return
  }
  await subscription.unsubscribe().catch(() => false)
  const active = await activeRegistration()
  await registerSubscription(active.pushManager, key, postPushSubscription)
}

/**
 * «Cerrar sesión» explícito (§6.7, D-263, D-269), antes de borrar el token: baja en el servidor
 * (máx. 3 s; si falla, p. ej. un 401, se sigue), baja en el navegador y cierre de los avisos
 * que queden en pantalla. Nunca lanza.
 */
export async function cleanupPushOnLogout(): Promise<void> {
  const registration = await getPushRegistration()
  if (!registration) return
  const subscription = await registration.pushManager.getSubscription().catch(() => null)
  // Si el tope del cierre ya pasó y el token se borró (o es de otra sesión), no se manda el DELETE.
  const token = getAccessToken()
  if (subscription && token) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), LOGOUT_DELETE_TIMEOUT_MS)
    try {
      await deletePushSubscription(subscription.endpoint, controller.signal)
    } catch {
      // Sin red, token caducado (401) o servidor lento: la fila se borra con el primer 404/410.
    } finally {
      clearTimeout(timer)
    }
  }
  await subscription?.unsubscribe().catch(() => false)
  await closeNotifications(registration)
}

/**
 * Sesión caducada (T-0056): solo se cierran los avisos en pantalla. La suscripción se queda para
 * que la resincronización la reenvíe al volver a entrar (sin ella no se vuelve a suscribir). Nunca lanza.
 */
export async function closeShownNotifications(): Promise<void> {
  const registration = await getPushRegistration().catch(() => null)
  if (registration) await closeNotifications(registration)
}

async function closeNotifications(registration: ServiceWorkerRegistration) {
  const notifications = await registration.getNotifications().catch(() => [] as Notification[])
  notifications.forEach((notification) => notification.close())
}

/** Tras «Quitar» este dispositivo o «Quitar todos»: baja también en el navegador, para que la resincronización no lo vuelva a dar de alta. */
export async function unsubscribeThisDevice(): Promise<void> {
  const subscription = await getCurrentSubscription()
  await subscription?.unsubscribe().catch(() => false)
}
