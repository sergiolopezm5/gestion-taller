import { describe, expect, it } from 'vitest'
import offlineHtml from '../../../public/offline.html?raw'
import swSource from '../../sw.ts?raw'
import { NAVIGATION_DENYLIST, shouldHandleNavigation } from './sw-routing'
import { shouldRegisterServiceWorker } from './register-sw'

const navigate = { mode: 'navigate' }

describe('sw-routing', () => {
  it('no intercepta /api/* ni /tv/*', () => {
    for (const path of ['/api/x', '/api/public/pwa/k/manifest.webmanifest', '/api/display/t/today', '/tv/abc']) {
      expect(shouldHandleNavigation(navigate, path)).toBe(false)
    }
  })

  it('sí intercepta la navegación a rutas de la app', () => {
    for (const path of ['/dashboard', '/work-orders/123', '/login', '/']) {
      expect(shouldHandleNavigation(navigate, path)).toBe(true)
    }
  })

  it('solo las navegaciones: una petición de datos no se intercepta', () => {
    expect(shouldHandleNavigation({ mode: 'cors' }, '/dashboard')).toBe(false)
  })

  it('la denylist que usa Workbox casa con /api/x y /tv/x y no con /dashboard', () => {
    const denied = (pathname: string) => NAVIGATION_DENYLIST.some((pattern) => pattern.test(pathname))
    expect(denied('/api/x')).toBe(true)
    expect(denied('/tv/x')).toBe(true)
    expect(denied('/dashboard')).toBe(false)
  })

  it('sw.ts pasa esa misma denylist a la ruta de navegación', () => {
    expect(swSource).toContain('denylist: NAVIGATION_DENYLIST')
  })

  it('sw.ts no registra rutas propias para /api y solo tiene la de navegación', () => {
    const withoutComments = swSource.replace(/\/\/.*$/gm, '')
    expect(withoutComments).not.toMatch(/['"`]\/api/)
    expect(withoutComments.match(/registerRoute\(/g)).toHaveLength(1)
  })

  it('sw.ts valida el push y el clic con los módulos probados, y no gestiona pushsubscriptionchange (T-0038)', () => {
    const withoutComments = swSource.replace(/\/\/.*$/gm, '')
    expect(withoutComments).toContain('notificationFromPushData(event.data)')
    expect(withoutComments).toContain('notificationTargetUrl(event.notification.data)')
    expect(withoutComments).toContain('pickWindowClient(windows, self.location.origin)')
    expect(withoutComments).toContain("includeUncontrolled: true")
    expect(withoutComments).not.toContain('pushsubscriptionchange')
  })
})

describe('offline.html', () => {
  it('no lleva scripts ni manejadores en línea', () => {
    expect(offlineHtml.toLowerCase()).not.toContain('<script')
    expect(offlineHtml).not.toMatch(/\son[a-z]+\s*=/i)
  })

  it('está en español con el botón Reintentar hacia /', () => {
    expect(offlineHtml).toContain('Sin conexión')
    expect(offlineHtml).toContain('La app necesita internet para funcionar. Comprueba la conexión y vuelve a intentarlo.')
    expect(offlineHtml).toContain('<a href="/">Reintentar</a>')
  })
})

describe('shouldRegisterServiceWorker', () => {
  const ok = { hasServiceWorker: true, isSecureContext: true, pathname: '/dashboard' }
  it('registra en la app y también en /login', () => {
    expect(shouldRegisterServiceWorker(ok)).toBe(true)
    expect(shouldRegisterServiceWorker({ ...ok, pathname: '/login' })).toBe(true)
  })
  it('no registra en /tv/*, sin contexto seguro ni sin soporte', () => {
    expect(shouldRegisterServiceWorker({ ...ok, pathname: '/tv/abc' })).toBe(false)
    expect(shouldRegisterServiceWorker({ ...ok, isSecureContext: false })).toBe(false)
    expect(shouldRegisterServiceWorker({ ...ok, hasServiceWorker: false })).toBe(false)
  })
})
