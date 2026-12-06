/// <reference lib="webworker" />
import { cleanupOutdatedCaches, matchPrecache, precacheAndRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import {
  NAVIGATION_DENYLIST,
  OFFLINE_FALLBACK_URL,
} from './shared/pwa/sw-routing'
import {
  notificationFromPushData,
  notificationTargetUrl,
  pickWindowClient,
} from './shared/pwa/push-notification'
import { NAVIGATE_ACK_MESSAGE, NAVIGATE_MESSAGE } from './shared/pwa/sw-messages'

declare const self: ServiceWorkerGlobalScope

// Solo estáticos con hash y offline.html (lista inyectada en el build). Sin index.html ni /api.
precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()

// Navegación: siempre la red; si falla, la página sin conexión del precache.
registerRoute(
  new NavigationRoute(
    async ({ request }) => {
      try {
        return await fetch(request)
      } catch {
        return (await matchPrecache(OFFLINE_FALLBACK_URL)) ?? Response.error()
      }
    },
    { denylist: NAVIGATION_DENYLIST },
  ),
)

// Sin ninguna ruta para /api/*: las peticiones van directas, sin respondWith.

self.addEventListener('message', (event) => {
  const data = event.data as { type?: unknown } | null
  if (data && data.type === 'SKIP_WAITING') void self.skipWaiting()
})

// Avisos push (T-0038, §7.1). Siempre se muestra un aviso: si el payload no vale, el genérico.
self.addEventListener('push', (event) => {
  const { title, options } = notificationFromPushData(event.data)
  event.waitUntil(self.registration.showNotification(title, options))
})

const NAVIGATE_ACK_TIMEOUT_MS = 1500

/** Pide a la ventana que navegue con su router; `true` si contesta a tiempo. */
function askWindowToNavigate(client: WindowClient, url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const channel = new MessageChannel()
    const timer = setTimeout(() => resolve(false), NAVIGATE_ACK_TIMEOUT_MS)
    channel.port1.onmessage = (message: MessageEvent) => {
      const data = message.data as { type?: unknown } | null
      if (data && data.type === NAVIGATE_ACK_MESSAGE) {
        clearTimeout(timer)
        resolve(true)
      }
    }
    client.postMessage({ type: NAVIGATE_MESSAGE, url }, [channel.port2])
  })
}

async function openFromNotification(url: string) {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  // Nunca una ventana de la TV (`/tv/*`): se abriría la app en la pantalla del taller.
  const target = pickWindowClient(windows, self.location.origin)
  if (!target) {
    await self.clients.openWindow(url)
    return
  }
  const focused = await target.focus().catch(() => target)
  if (await askWindowToNavigate(focused, url)) return
  try {
    await focused.navigate(url)
  } catch {
    await self.clients.openWindow(url)
  }
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  // La url se valida otra vez: `data` pudo guardarla otra versión del SW.
  const url = notificationTargetUrl(event.notification.data)
  event.waitUntil(openFromNotification(url))
})

// `pushsubscriptionchange` no se gestiona: el SW no tiene el JWT; la app resincroniza al arrancar (D-265).
