import { describe, expect, it } from 'vitest'
import { env } from '@/shared/config/env'
import {
  buildIconUrl,
  buildLogoUrl,
  buildManifestUrl,
  isValidAppKey,
  manifestHasLogo,
  normalizeShortName,
  normalizeThemeColor,
  parseBranding,
  readStoredBranding,
  resolveApiAssetUrl,
  validateLogoFile,
  validateShortName,
} from './app-branding'

const KEY = 'abcdefghijklmnopqrstuvwx'

describe('isValidAppKey', () => {
  it('acepta 24 caracteres base64url', () => {
    expect(isValidAppKey(KEY)).toBe(true)
    expect(isValidAppKey('A-_9'.repeat(6))).toBe(true)
  })
  it('rechaza longitud, caracteres y tipos incorrectos', () => {
    expect(isValidAppKey(KEY.slice(1))).toBe(false)
    expect(isValidAppKey(`${KEY}a`)).toBe(false)
    expect(isValidAppKey('../'.repeat(8))).toBe(false)
    expect(isValidAppKey(`${KEY.slice(1)}/`)).toBe(false)
    expect(isValidAppKey(null)).toBe(false)
  })
})

describe('buildLogoUrl', () => {
  it('construye la URL con la versión', () => {
    expect(buildLogoUrl({ appKey: KEY, logoVersion: 3, hasLogo: true })).toBe(
      `${env.apiBaseUrl}/public/pwa/${KEY}/logo.png?v=3`,
    )
  })
  it('es null sin logo, con clave inválida o sin datos (aunque logoVersion > 0)', () => {
    expect(buildLogoUrl({ appKey: KEY, logoVersion: 4, hasLogo: false })).toBeNull()
    expect(buildLogoUrl({ appKey: 'mala', logoVersion: 1, hasLogo: true })).toBeNull()
    expect(buildLogoUrl(undefined)).toBeNull()
  })
})

describe('resolveApiAssetUrl', () => {
  it('sustituye el prefijo /api/ por la base de la API', () => {
    expect(resolveApiAssetUrl('/api/display/tok/logo.png?v=2')).toBe(
      `${env.apiBaseUrl}/display/tok/logo.png?v=2`,
    )
  })
  it('deja igual el resto y devuelve null si no hay URL', () => {
    expect(resolveApiAssetUrl('https://cdn.example.com/a.png')).toBe('https://cdn.example.com/a.png')
    expect(resolveApiAssetUrl('/apix/a.png')).toBe('/apix/a.png')
    expect(resolveApiAssetUrl(null)).toBeNull()
    expect(resolveApiAssetUrl('')).toBeNull()
  })
})

describe('nombre corto', () => {
  it('normaliza: recorta y vacío → null', () => {
    expect(normalizeShortName('  Taller  ')).toBe('Taller')
    expect(normalizeShortName('   ')).toBeNull()
  })
  it('valida hasta 12 caracteres tras recortar', () => {
    expect(validateShortName('')).toBeNull()
    expect(validateShortName(`  ${'a'.repeat(12)}  `)).toBeNull()
    expect(validateShortName('a'.repeat(13))).toMatch(/12/)
  })
})

describe('validateLogoFile', () => {
  it('acepta PNG, JPEG y WebP hasta 2 MB', () => {
    expect(validateLogoFile({ type: 'image/png', size: 2 * 1024 * 1024 })).toBeNull()
    expect(validateLogoFile({ type: 'image/webp', size: 10 })).toBeNull()
  })
  it('rechaza otros tipos y el exceso de tamaño', () => {
    expect(validateLogoFile({ type: 'image/svg+xml', size: 10 })).not.toBeNull()
    expect(validateLogoFile({ type: 'image/png', size: 2 * 1024 * 1024 + 1 })).not.toBeNull()
  })
})

describe('parseBranding y readStoredBranding', () => {
  const valid = { appKey: KEY, appName: 'Taller Pérez', appShortName: 'Pérez', logoVersion: 2, hasLogo: true }

  function fakeStorage(initial: string | null) {
    let value = initial
    return {
      getItem: () => value,
      setItem: (_key: string, next: string) => {
        value = next
      },
      removeItem: () => {
        value = null
      },
      peek: () => value,
    }
  }

  it('acepta una marca válida (con nombre corto nulo)', () => {
    expect(parseBranding(valid)).toEqual(valid)
    expect(parseBranding({ ...valid, appShortName: null })?.appShortName).toBeNull()
  })

  it.each([
    ['appKey mal formada', { ...valid, appKey: 'corta' }],
    ['appKey con caracteres raros', { ...valid, appKey: `${KEY.slice(1)}/` }],
    ['appName de 46', { ...valid, appName: 'a'.repeat(46) }],
    ['appName vacío', { ...valid, appName: '  ' }],
    ['appShortName de 13', { ...valid, appShortName: 'a'.repeat(13) }],
    ['logoVersion negativa', { ...valid, logoVersion: -1 }],
    ['logoVersion decimal', { ...valid, logoVersion: 1.5 }],
    ['logoVersion texto', { ...valid, logoVersion: '1' }],
    ['hasLogo no booleano', { ...valid, hasLogo: 1 }],
  ])('descarta entera si falla %s', (_name, value) => {
    expect(parseBranding(value)).toBeNull()
  })

  it('readStoredBranding devuelve la marca válida', () => {
    expect(readStoredBranding(fakeStorage(JSON.stringify(valid)))).toEqual(valid)
  })

  it('readStoredBranding descarta y borra una marca inválida o con JSON roto', () => {
    const bad = fakeStorage(JSON.stringify({ ...valid, appKey: '../../etc/passwd' }))
    expect(readStoredBranding(bad)).toBeNull()
    expect(bad.peek()).toBeNull()

    const broken = fakeStorage('{no es json')
    expect(readStoredBranding(broken)).toBeNull()
    expect(broken.peek()).toBeNull()
  })

  it('readStoredBranding sin marca guardada devuelve null', () => {
    expect(readStoredBranding(fakeStorage(null))).toBeNull()
  })
})

describe('URLs de icono y manifiesto', () => {
  it('salen de la clave validada', () => {
    expect(buildManifestUrl(KEY)).toBe(`${env.apiBaseUrl}/public/pwa/${KEY}/manifest.webmanifest`)
    expect(buildManifestUrl('../x')).toBeNull()
    expect(buildIconUrl({ appKey: KEY, logoVersion: 4, hasLogo: true }, 'favicon-32.png')).toBe(
      `${env.apiBaseUrl}/public/pwa/${KEY}/icons/favicon-32.png?v=4`,
    )
    expect(buildIconUrl({ appKey: KEY, logoVersion: 4, hasLogo: false }, 'favicon-32.png')).toBeNull()
  })

  it('normalizeThemeColor solo admite #RRGGBB', () => {
    expect(normalizeThemeColor('#abcdef')).toBe('#ABCDEF')
    expect(normalizeThemeColor('red')).toBe('#2575FF')
    expect(normalizeThemeColor('#fff')).toBe('#2575FF')
    expect(normalizeThemeColor(undefined)).toBe('#2575FF')
  })

  it('manifestHasLogo solo mira si el primer icono es del taller', () => {
    expect(manifestHasLogo({ icons: [{ src: '/api/public/pwa/x/icons/icon-192.png?v=1' }] })).toBe(true)
    expect(manifestHasLogo({ icons: [{ src: '/icons/default-192.png' }] })).toBe(false)
    expect(manifestHasLogo({ icons: [{ src: 'https://evil.example/api/public/pwa/x' }] })).toBe(false)
    expect(manifestHasLogo({})).toBe(false)
  })
})
