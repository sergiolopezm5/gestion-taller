/// <reference lib="webworker" />
import { cleanupOutdatedCaches, matchPrecache, precacheAndRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import {
  NAVIGATION_DENYLIST,
  OFFLINE_FALLBACK_URL,
} from './shared/pwa/sw-routing'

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
