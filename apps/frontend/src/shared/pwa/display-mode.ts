export type DisplayModeEnv = {
  matchMedia?: (query: string) => { matches: boolean }
  /** `navigator.standalone` (solo iOS). */
  standalone?: boolean
}

/**
 * ¿Estamos dentro de la app instalada? Solo `standalone` (el `display` del manifiesto) o
 * `navigator.standalone` (§4.2). Es lo que habilita `?k=` y la marca en el login: un navegador
 * normal a pantalla completa (F11) no cuenta.
 */
export function isAppModeFor(env: DisplayModeEnv): boolean {
  if (env.standalone === true) return true
  if (!env.matchMedia) return false
  return env.matchMedia('(display-mode: standalone)').matches
}

/** Para ocultar «Instalar app» (§4.1.5) basta con estar en la app o a pantalla completa. */
export function isAppOrFullscreenFor(env: DisplayModeEnv): boolean {
  if (isAppModeFor(env)) return true
  return env.matchMedia?.('(display-mode: fullscreen)').matches === true
}

function currentEnv(): DisplayModeEnv {
  const nav = window.navigator as Navigator & { standalone?: boolean }
  return {
    matchMedia: typeof window.matchMedia === 'function' ? (query) => window.matchMedia(query) : undefined,
    standalone: nav.standalone,
  }
}

export function isAppMode(): boolean {
  return typeof window !== 'undefined' && isAppModeFor(currentEnv())
}

export function isAppOrFullscreen(): boolean {
  return typeof window !== 'undefined' && isAppOrFullscreenFor(currentEnv())
}
