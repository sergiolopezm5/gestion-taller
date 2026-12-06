export type InstallMode = 'prompt' | 'ios-steps' | 'installed' | 'unavailable'

export type InstallEnv = {
  /** `display-mode` standalone o fullscreen, o `navigator.standalone === true`. */
  isAppMode: boolean
  /** Ya se disparó `appinstalled` en esta sesión. */
  appInstalled: boolean
  isSecureContext: boolean
  /** Hay un `beforeinstallprompt` guardado. */
  hasPrompt: boolean
  isIos: boolean
}

/** §4.1 puntos 4 y 5 del spec de la PWA. */
export function installMode(env: InstallEnv): InstallMode {
  if (env.isAppMode || env.appInstalled) return 'installed'
  if (!env.isSecureContext) return 'unavailable'
  if (env.hasPrompt) return 'prompt'
  if (env.isIos) return 'ios-steps'
  return 'unavailable'
}

/** Por qué no se ofrece instalar (para la página «App y avisos»). */
export function installUnavailableReason(
  env: Pick<InstallEnv, 'isSecureContext'> & {
    /** El navegador tiene `beforeinstallprompt` (Chrome, Edge): sabe instalar, aunque ahora no lo ofrezca. */
    supportsInstallPrompt: boolean
  },
): string {
  if (!env.isSecureContext) {
    return 'Para instalar la app hace falta abrir la página con una conexión segura (https).'
  }
  if (env.supportsInstallPrompt) {
    // Chrome y Edge no lanzan el aviso si la app ya está instalada o si aún no la dan por instalable.
    return 'Si ya la tienes instalada, ábrela desde su icono. Si no, usa el botón de instalar de la barra de direcciones o el menú ⋮ > Transmitir, guardar y compartir > Instalar página.'
  }
  return 'Este navegador no permite instalar la app. Prueba con Chrome o Edge, o con Safari en el iPhone.'
}

/** ¿El navegador conoce `beforeinstallprompt`? (detección por API, no por user agent). */
export function supportsInstallPromptFor(win: object): boolean {
  return 'onbeforeinstallprompt' in win
}

export function detectIos(nav: { userAgent: string; platform?: string; maxTouchPoints?: number }): boolean {
  if (/iPad|iPhone|iPod/.test(nav.userAgent)) return true
  // iPadOS 13+ se presenta como Mac con pantalla táctil.
  return nav.platform === 'MacIntel' && (nav.maxTouchPoints ?? 0) > 1
}
