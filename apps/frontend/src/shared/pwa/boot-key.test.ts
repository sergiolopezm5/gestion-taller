import { describe, expect, it } from 'vitest'
import { httpRequest } from '@/shared/api/http-client'
import type { AppBranding } from '@/shared/lib/app-branding'
import { processBootKey, type BootKeyDeps } from './boot-key'

const KEY = 'abcdefghijklmnopqrstuvwx'
const manifest = {
  name: 'Taller Pérez',
  short_name: 'Pérez',
  icons: [{ src: `/api/public/pwa/${KEY}/icons/icon-192.png?v=3` }],
}

function setup(overrides: Partial<BootKeyDeps> & { manifest?: unknown } = {}) {
  const saved: AppBranding[] = []
  const urls: string[] = []
  const requested: string[] = []
  const deps: BootKeyDeps = {
    search: `?source=pwa&k=${KEY}`,
    pathname: '/login',
    hash: '',
    isAppMode: true,
    hasStoredBranding: false,
    fetchManifest: async (key) => {
      requested.push(key)
      return 'manifest' in overrides ? overrides.manifest : manifest
    },
    saveBranding: (branding) => saved.push(branding),
    replaceUrl: (url) => urls.push(url),
    ...overrides,
  }
  return { deps, saved, urls, requested }
}

describe('processBootKey', () => {
  it('modo app con clave válida: pide el manifiesto, guarda la marca y quita k', async () => {
    const { deps, saved, urls, requested } = setup()
    await processBootKey(deps)
    expect(requested).toEqual([KEY])
    expect(saved).toEqual([
      { appKey: KEY, appName: 'Taller Pérez', appShortName: 'Pérez', logoVersion: 0, hasLogo: true },
    ])
    expect(urls).toEqual(['/login?source=pwa'])
  })

  it('pestaña normal: ignora k y la quita de la URL', async () => {
    const { deps, saved, urls, requested } = setup({ isAppMode: false })
    await processBootKey(deps)
    expect(requested).toEqual([])
    expect(saved).toEqual([])
    expect(urls).toEqual(['/login?source=pwa'])
  })

  it('k mal formada: ignorada y quitada', async () => {
    for (const bad of ['corta', `${KEY}a`, '../../etc/passwd', '']) {
      const { deps, saved, urls, requested } = setup({ search: `?k=${encodeURIComponent(bad)}` })
      await processBootKey(deps)
      expect(requested).toEqual([])
      expect(saved).toEqual([])
      expect(urls).toEqual(['/login'])
    }
  })

  it('conserva el resto de la query y el hash al quitar k', async () => {
    const { deps, urls } = setup({ search: `?a=1&k=${KEY}&b=2`, hash: '#x', isAppMode: false })
    await processBootKey(deps)
    expect(urls).toEqual(['/login?a=1&b=2#x'])
  })

  it('sin k no toca la URL ni pide nada', async () => {
    const { deps, urls, requested } = setup({ search: '?source=pwa' })
    await processBootKey(deps)
    expect(urls).toEqual([])
    expect(requested).toEqual([])
  })

  it('con marca guardada no vuelve a pedir el manifiesto, pero sí quita k', async () => {
    const { deps, urls, requested } = setup({ hasStoredBranding: true })
    await processBootKey(deps)
    expect(requested).toEqual([])
    expect(urls).toHaveLength(1)
  })

  it('icons[].src externo no cambia nada: solo cuenta como booleano', async () => {
    const { deps, saved } = setup({
      manifest: { name: 'X', short_name: 'X', icons: [{ src: 'https://evil.example/logo.png' }] },
    })
    await processBootKey(deps)
    expect(saved).toHaveLength(1)
    expect(saved[0].hasLogo).toBe(false)
    expect(JSON.stringify(saved[0])).not.toContain('evil')
  })

  it('un manifiesto con icono genérico se guarda sin logo', async () => {
    const { deps, saved } = setup({ manifest: { name: 'X', icons: [{ src: '/icons/default-192.png' }] } })
    await processBootKey(deps)
    expect(saved[0]).toMatchObject({ hasLogo: false, appShortName: null })
  })

  it('recorta name a 45 y short_name a 12', async () => {
    const { deps, saved } = setup({
      manifest: { name: 'N'.repeat(500), short_name: 'S'.repeat(500), icons: [] },
    })
    await processBootKey(deps)
    expect(Array.from(saved[0].appName)).toHaveLength(45)
    expect(Array.from(saved[0].appShortName ?? '')).toHaveLength(12)
  })

  it('manifiesto inválido o petición fallida: no guarda y quita k igualmente', async () => {
    for (const bad of [null, 'texto', { short_name: 'x' }, { name: 5 }]) {
      const { deps, saved, urls } = setup({ manifest: bad })
      await processBootKey(deps)
      expect(saved).toEqual([])
      expect(urls).toHaveLength(1)
    }
    const failing = setup({
      fetchManifest: async () => {
        throw new Error('404')
      },
    })
    await processBootKey(failing.deps)
    expect(failing.saved).toEqual([])
    expect(failing.urls).toEqual(['/login?source=pwa'])
  })

  it('quita k aunque replaceState falle', async () => {
    const { deps, saved } = setup({
      replaceUrl: () => {
        throw new Error('SecurityError')
      },
    })
    await processBootKey(deps)
    expect(saved).toHaveLength(1)
  })

  it('la petición real va sin Authorization (httpRequest con auth: false)', async () => {
    const calls: { url: string; headers: Headers }[] = []
    const originalFetch = globalThis.fetch
    const originalStorage = (globalThis as { localStorage?: unknown }).localStorage
    ;(globalThis as { localStorage?: unknown }).localStorage = {
      getItem: () => 'token-secreto',
    }
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), headers: new Headers(init?.headers) })
      return new Response(JSON.stringify(manifest), { status: 200 })
    }) as typeof fetch
    try {
      const { deps, saved } = setup({
        fetchManifest: (key) => httpRequest<unknown>(`/public/pwa/${key}/manifest.webmanifest`, { auth: false }),
      })
      await processBootKey(deps)
      expect(saved).toHaveLength(1)
      expect(calls).toHaveLength(1)
      expect(calls[0].url).toContain(`/public/pwa/${KEY}/manifest.webmanifest`)
      expect(calls[0].headers.has('Authorization')).toBe(false)
    } finally {
      globalThis.fetch = originalFetch
      ;(globalThis as { localStorage?: unknown }).localStorage = originalStorage
    }
  })
})
