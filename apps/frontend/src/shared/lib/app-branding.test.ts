import { describe, expect, it } from 'vitest'
import { env } from '@/shared/config/env'
import {
  buildLogoUrl,
  isValidAppKey,
  normalizeShortName,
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
