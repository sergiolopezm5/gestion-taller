/**
 * Estado de los avisos en este dispositivo (spec §4.4 y §9). Puro: la página lo calcula con lo
 * que lee del navegador y del servidor, y Vitest prueba cada rama.
 */
export type PushState =
  | 'disabled-server'
  | 'ios-needs-install'
  | 'unsupported'
  | 'denied'
  | 'default'
  | 'granted-unsubscribed'
  | 'subscribed'

export type PushEnv = {
  /** `GET /push/config` → `enabled`. */
  serverEnabled: boolean
  isSecureContext: boolean
  hasServiceWorker: boolean
  hasPushManager: boolean
  hasNotification: boolean
  isIos: boolean
  /** Abierta desde el icono (`display-mode: standalone` o `navigator.standalone`). */
  isAppMode: boolean
  permission: NotificationPermission
  hasSubscription: boolean
}

export function pushState(env: PushEnv): PushState {
  if (!env.serverEnabled) return 'disabled-server'
  // En iPhone, Safari no expone PushManager fuera de la app instalada: se dice cómo instalarla.
  if (env.isIos && !env.isAppMode) return 'ios-needs-install'
  if (!env.isSecureContext || !env.hasServiceWorker || !env.hasPushManager || !env.hasNotification) {
    return 'unsupported'
  }
  if (env.permission === 'denied') return 'denied'
  if (env.permission === 'default') return 'default'
  return env.hasSubscription ? 'subscribed' : 'granted-unsubscribed'
}
