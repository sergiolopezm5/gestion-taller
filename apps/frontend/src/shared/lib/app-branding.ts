import { env } from '@/shared/config/env'

export type AppBranding = {
  appKey: string
  appName: string
  appShortName: string | null
  logoVersion: number
  hasLogo: boolean
}

export const APP_KEY_PATTERN = /^[A-Za-z0-9_-]{24}$/
export const SHORT_NAME_MAX_LENGTH = 12
export const LOGO_MAX_BYTES = 2 * 1024 * 1024
export const LOGO_ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const

export function isValidAppKey(value: unknown): value is string {
  return typeof value === 'string' && APP_KEY_PATTERN.test(value)
}

/** URL pública del logo del taller, o null si no hay logo o la clave no es válida. */
export function buildLogoUrl(
  branding: Pick<AppBranding, 'appKey' | 'logoVersion' | 'hasLogo'> | null | undefined,
): string | null {
  if (!branding || !branding.hasLogo || !isValidAppKey(branding.appKey)) return null
  const version = Number.isFinite(branding.logoVersion) ? Math.max(0, Math.trunc(branding.logoVersion)) : 0
  return `${env.apiBaseUrl}/public/pwa/${branding.appKey}/logo.png?v=${version}`
}

/** Las URLs relativas con `/api/` (la TV) se resuelven contra la base de la API; el resto se deja igual. */
export function resolveApiAssetUrl(url: string): string
export function resolveApiAssetUrl(url: string | null | undefined): string | null
export function resolveApiAssetUrl(url: string | null | undefined): string | null {
  if (!url) return null
  if (url.startsWith('/api/')) return `${env.apiBaseUrl}/${url.slice('/api/'.length)}`
  return url
}

/** Recorta y convierte el vacío en null. */
export function normalizeShortName(value: string): string | null {
  const trimmed = value.trim()
  return trimmed ? trimmed : null
}

/** Devuelve el mensaje de error, o null si el nombre corto es válido. */
export function validateShortName(value: string): string | null {
  const normalized = normalizeShortName(value)
  if (normalized && Array.from(normalized).length > SHORT_NAME_MAX_LENGTH) {
    return `El nombre corto no puede pasar de ${SHORT_NAME_MAX_LENGTH} caracteres.`
  }
  return null
}

/** Ayuda previa a la subida; el servidor es quien manda. */
export function validateLogoFile(file: { type: string; size: number }): string | null {
  if (!(LOGO_ACCEPTED_TYPES as readonly string[]).includes(file.type)) {
    return 'El logo debe ser una imagen PNG, JPEG o WebP.'
  }
  if (file.size > LOGO_MAX_BYTES) return 'El logo no puede pasar de 2 MB.'
  return null
}
