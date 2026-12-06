import { useSyncExternalStore } from 'react'
import { isOwnServiceWorkerMessage, NAVIGATE_ACK_MESSAGE, navigateTarget } from './sw-messages'

const SW_URL = '/sw.js'
const UPDATE_CHECK_MS = 60 * 60 * 1000

export type SwRegisterEnv = {
  hasServiceWorker: boolean
  isSecureContext: boolean
  pathname: string
}

/** §7.1: solo con SW y contexto seguro, y nunca desde la TV (`/tv/*`). También en /login. */
export function shouldRegisterServiceWorker(env: SwRegisterEnv): boolean {
  return env.hasServiceWorker && env.isSecureContext && !env.pathname.startsWith('/tv/')
}

let updateAvailable = false
let waitingWorker: ServiceWorker | null = null
const listeners = new Set<() => void>()
let started = false

function setWaiting(worker: ServiceWorker | null) {
  waitingWorker = worker
  updateAvailable = worker !== null
  listeners.forEach((listener) => listener())
}

function trackWaiting(registration: ServiceWorkerRegistration) {
  // Con un SW ya activo que controla la página, un `waiting` es una versión nueva.
  if (registration.waiting && navigator.serviceWorker.controller) setWaiting(registration.waiting)

  registration.addEventListener('updatefound', () => {
    const installing = registration.installing
    if (!installing) return
    installing.addEventListener('statechange', () => {
      if (installing.state === 'installed' && navigator.serviceWorker.controller) setWaiting(installing)
    })
  })
}

/** Registra el SW (producción). Se llama desde `main.tsx`. */
export function registerServiceWorker() {
  if (started || typeof window === 'undefined' || !import.meta.env.PROD) return
  if (
    !shouldRegisterServiceWorker({
      hasServiceWorker: 'serviceWorker' in navigator,
      isSecureContext: window.isSecureContext,
      pathname: window.location.pathname,
    })
  ) {
    return
  }
  started = true

  const register = () => {
    navigator.serviceWorker
      .register(SW_URL, { scope: '/' })
      .then((registration) => {
        trackWaiting(registration)
        const check = () => {
          registration.update().catch(() => undefined)
        }
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') check()
        })
        window.setInterval(check, UPDATE_CHECK_MS)
      })
      .catch(() => undefined)
  }
  if (document.readyState === 'complete') register()
  else window.addEventListener('load', register, { once: true })
}

/** Activa la versión nueva: SKIP_WAITING y recarga cuando el SW nuevo toma el control. */
export function applyUpdate() {
  if (!waitingWorker) return
  let reloading = false
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return
    reloading = true
    window.location.reload()
  })
  waitingWorker.postMessage({ type: 'SKIP_WAITING' })
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useServiceWorkerUpdate(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => updateAvailable,
    () => false,
  )
}

/**
 * Escucha el `NAVIGATE` que manda el SW al tocar un aviso (§7.1, SEC-40). Solo del SW de este
 * origen, y la `url` se valida otra vez. Contesta por el puerto para que el SW no recargue.
 */
export function listenServiceWorkerNavigate(onNavigate: (url: string) => void): () => void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return () => undefined
  const container = navigator.serviceWorker
  const handler = (event: MessageEvent) => {
    const source = event.source
    const sourceScriptUrl =
      typeof ServiceWorker !== 'undefined' && source instanceof ServiceWorker ? source.scriptURL : null
    if (!isOwnServiceWorkerMessage({ origin: event.origin, sourceScriptUrl }, window.location.origin)) return
    const url = navigateTarget(event.data)
    if (url === null) return
    event.ports[0]?.postMessage({ type: NAVIGATE_ACK_MESSAGE })
    onNavigate(url)
  }
  container.addEventListener('message', handler)
  container.startMessages()
  return () => container.removeEventListener('message', handler)
}
