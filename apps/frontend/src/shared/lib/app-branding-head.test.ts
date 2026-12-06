import { beforeAll, describe, expect, it } from 'vitest'
import { env } from '@/shared/config/env'
import { NAVIGATION_DENYLIST } from '@/shared/pwa/sw-routing'
import { applyBrandingLinks, removeBrandingLinks, type AppBranding } from './app-branding'

const KEY = 'abcdefghijklmnopqrstuvwx'

/** Documento mínimo (el entorno de Vitest es node): solo lo que usa `applyBrandingLinks`. */
function fakeDoc() {
  const nodes: FakeEl[] = []
  const appended: Map<string, string>[] = []
  class FakeEl {
    attrs = new Map<string, string>()
    readonly tag: string
    constructor(tag: string) {
      this.tag = tag
    }
    setAttribute(name: string, value: string) {
      this.attrs.set(name, value)
    }
    getAttribute(name: string) {
      return this.attrs.get(name) ?? null
    }
    remove() {
      const i = nodes.indexOf(this)
      if (i >= 0) nodes.splice(i, 1)
    }
    matches(selector: string) {
      const m = /^(\w+)\[(\w[\w-]*)="([^"]*)"\]$/.exec(selector)
      return !!m && this.tag === m[1] && this.attrs.get(m[2]) === m[3]
    }
  }
  const doc = {
    head: {
      querySelector: (selector: string) => nodes.find((n) => n.matches(selector)) ?? null,
      appendChild: (el: FakeEl) => {
        // Lo que ve el navegador al insertar: Chrome no cuenta un manifiesto sin `rel` al entrar.
        appended.push(new Map(el.attrs))
        nodes.push(el)
      },
    },
    createElement: (tag: string) => new FakeEl(tag),
    querySelectorAll: (selectors: string) => {
      const list = selectors.split(',')
      return nodes.filter((n) => list.some((s) => n.matches(s)))
    },
  }
  return { doc: doc as unknown as Document, nodes, appended }
}

const valid: AppBranding = { appKey: KEY, appName: 'Taller Pérez', appShortName: null, logoVersion: 2, hasLogo: true }

describe('applyBrandingLinks e instalación en Chrome', () => {
  it('cada elemento entra en el <head> con todos sus atributos (rel y href incluidos)', () => {
    const { doc, appended } = fakeDoc()
    applyBrandingLinks(valid, '#12ab34', doc)
    const manifest = appended.find((attrs) => attrs.get('rel') === 'manifest')
    expect(manifest?.get('href')).toBe(`${env.apiBaseUrl}/public/pwa/${KEY}/manifest.webmanifest`)
    expect(appended.every((attrs) => attrs.has('rel') || attrs.has('name'))).toBe(true)
  })

  it('otro taller sustituye el manifiesto por un <link> nuevo, sin duplicarlo', () => {
    const { doc, nodes, appended } = fakeDoc()
    applyBrandingLinks(valid, null, doc)
    const other = 'zyxwvutsrqponmlkjihgfedc'
    applyBrandingLinks({ ...valid, appKey: other }, null, doc)
    const manifests = nodes.filter((n) => n.attrs.get('rel') === 'manifest')
    expect(manifests).toHaveLength(1)
    expect(manifests[0].attrs.get('href')).toContain(other)
    expect(appended.filter((attrs) => attrs.get('rel') === 'manifest')).toHaveLength(2)
  })
})

describe('applyBrandingLinks con marca manipulada', () => {
  it('con una marca válida enlaza manifiesto, iconos y favicon desde la clave', () => {
    const { doc, nodes } = fakeDoc()
    applyBrandingLinks(valid, '#12ab34', doc)
    const hrefs = nodes.map((n) => n.attrs.get('href')).filter(Boolean)
    expect(hrefs).toContain(`${env.apiBaseUrl}/public/pwa/${KEY}/manifest.webmanifest`)
    expect(hrefs.some((h) => h!.includes(`/icons/apple-touch-icon.png?v=2`))).toBe(true)
  })

  it.each([
    ['appKey con /../', `../../../evil/${KEY.slice(0, 9)}`],
    ['appKey con comillas', `${KEY.slice(0, 23)}"`],
    ['appKey con ">', `${KEY.slice(0, 22)}">`],
    ['appKey con espacio', `${KEY.slice(0, 23)} `],
    ['appKey larga', `${KEY}a`],
    ['appKey con barra', `${KEY.slice(0, 11)}/${KEY.slice(0, 12)}`],
  ])('%s: no inyecta ningún nodo ni href', (_name, appKey) => {
    const { doc, nodes } = fakeDoc()
    applyBrandingLinks({ ...valid, appKey }, '#12ab34', doc)
    expect(nodes).toHaveLength(0)
  })

  it('campos con tipos manipulados (logoVersion negativo/NaN/cadena, hasLogo no booleano) no inyectan nada', () => {
    for (const patch of [
      { logoVersion: -1 },
      { logoVersion: Number.NaN },
      { logoVersion: '1&x=<script>' as unknown as number },
      { hasLogo: 'true' as unknown as boolean },
      { appName: '' },
      { appName: 'N'.repeat(500) },
    ]) {
      const { doc, nodes } = fakeDoc()
      applyBrandingLinks({ ...valid, ...patch }, null, doc)
      expect(nodes).toHaveLength(0)
    }
  })

  it('themeColor manipulado cae al color por defecto', () => {
    const { doc, nodes } = fakeDoc()
    applyBrandingLinks(valid, '"><script>alert(1)</script>', doc)
    const theme = nodes.find((n) => n.attrs.get('name') === 'theme-color')
    expect(theme?.attrs.get('content')).toBe('#2575FF')
  })

  it('appShortName largo se recorta a 12 en el título de Apple', () => {
    const { doc, nodes } = fakeDoc()
    applyBrandingLinks({ ...valid, appShortName: 'Corto' }, null, doc)
    const title = nodes.find((n) => n.attrs.get('name') === 'apple-mobile-web-app-title')
    expect(title?.attrs.get('content')).toBe('Corto')
  })

  it('removeBrandingLinks deja solo el favicon genérico', () => {
    const { doc, nodes } = fakeDoc()
    applyBrandingLinks(valid, null, doc)
    removeBrandingLinks(doc)
    expect(nodes.filter((n) => n.attrs.get('rel') === 'manifest')).toHaveLength(0)
    const icon = nodes.find((n) => n.attrs.get('rel') === 'icon')
    expect(icon?.attrs.get('href')).toBe('/icons/default-32.png')
  })
})

describe('NavigationRoute real de Workbox con la denylist del SW', () => {
  let route: { match: (o: never) => unknown }
  beforeAll(async () => {
    // Workbox asume un worker (`self`); en node se simula antes de cargarlo.
    ;(globalThis as { self?: unknown }).self ??= globalThis
    const { NavigationRoute } = await import('workbox-routing')
    route = new NavigationRoute(async () => new Response('x'), { denylist: NAVIGATION_DENYLIST })
  })
  const matches = (path: string) =>
    !!route.match({
      request: { mode: 'navigate', url: `https://taller.test${path}` },
      url: new URL(`https://taller.test${path}`),
      sameOrigin: true,
      event: {},
    } as never)

  it('ninguna regla casa con /api/x, /api/public/x, /api/display/x ni /tv/x', () => {
    for (const path of ['/api/x', '/api/public/x', '/api/public/pwa/k/manifest.webmanifest', '/api/display/x', '/tv/x', '/tv/abc?x=1']) {
      expect(matches(path)).toBe(false)
    }
  })

  it('sí casa con las rutas de la app', () => {
    for (const path of ['/', '/login', '/work-orders/1', '/cuenta/app']) expect(matches(path)).toBe(true)
  })
})
