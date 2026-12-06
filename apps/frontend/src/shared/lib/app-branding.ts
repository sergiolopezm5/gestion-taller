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
export const APP_NAME_MAX_LENGTH = 45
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

// ---------------------------------------------------------------------------------------------
// Persistencia (D-251): la marca sobrevive al cierre de sesión y se valida SIEMPRE al leer.
// ---------------------------------------------------------------------------------------------

export const BRANDING_STORAGE_KEY = 'gestion_taller_app_branding'
const DEFAULT_THEME_COLOR = '#2575FF'
const THEME_COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/
const PUBLIC_PWA_PREFIX = '/api/public/pwa/'

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function codePoints(value: string): number {
  return Array.from(value).length
}

/** Recorta por caracteres (no por unidades UTF-16). */
export function truncateChars(value: string, max: number): string {
  return Array.from(value.trim()).slice(0, max).join('')
}

/** Valida una marca desconocida. Si algo falla, null (se descarta entera). */
export function parseBranding(raw: unknown): AppBranding | null {
  if (!raw || typeof raw !== 'object') return null
  const candidate = raw as Record<string, unknown>
  const { appKey, appName, appShortName, logoVersion, hasLogo } = candidate
  if (!isValidAppKey(appKey)) return null
  if (typeof appName !== 'string' || !appName.trim() || codePoints(appName) > APP_NAME_MAX_LENGTH) return null
  if (appShortName !== null && appShortName !== undefined) {
    if (typeof appShortName !== 'string' || codePoints(appShortName) > SHORT_NAME_MAX_LENGTH) return null
  }
  if (typeof logoVersion !== 'number' || !Number.isInteger(logoVersion) || logoVersion < 0) return null
  if (typeof hasLogo !== 'boolean') return null
  return { appKey, appName, appShortName: (appShortName as string | null | undefined) ?? null, logoVersion, hasLogo }
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/** Lee y valida la marca guardada. Si es inválida, la borra y devuelve null. */
export function readStoredBranding(storage: StorageLike | null = defaultStorage()): AppBranding | null {
  if (!storage) return null
  let text: string | null
  try {
    text = storage.getItem(BRANDING_STORAGE_KEY)
  } catch {
    return null
  }
  if (text === null) return null
  let parsed: AppBranding | null = null
  try {
    parsed = parseBranding(JSON.parse(text))
  } catch {
    parsed = null
  }
  if (!parsed) {
    try {
      storage.removeItem(BRANDING_STORAGE_KEY)
    } catch {
      // Almacenamiento no disponible: se ignora.
    }
  }
  return parsed
}

const brandingListeners = new Set<() => void>()
let cachedRaw: string | null | undefined
let cachedBranding: AppBranding | null = null

function notifyBranding() {
  brandingListeners.forEach((listener) => listener())
}

/** Guarda la marca (ya validada). Solo escribe y notifica si cambia. */
export function writeStoredBranding(branding: AppBranding, storage: StorageLike | null = defaultStorage()): void {
  const valid = parseBranding(branding)
  if (!valid || !storage) return
  const text = JSON.stringify(valid)
  try {
    if (storage.getItem(BRANDING_STORAGE_KEY) === text) return
    storage.setItem(BRANDING_STORAGE_KEY, text)
  } catch {
    return
  }
  notifyBranding()
}

export function subscribeBranding(listener: () => void) {
  brandingListeners.add(listener)
  return () => {
    brandingListeners.delete(listener)
  }
}

/** Instantánea estable para `useSyncExternalStore`: solo cambia cuando cambia el texto guardado. */
export function getStoredBrandingSnapshot(): AppBranding | null {
  const storage = defaultStorage()
  let raw: string | null = null
  try {
    raw = storage ? storage.getItem(BRANDING_STORAGE_KEY) : null
  } catch {
    raw = null
  }
  if (raw === cachedRaw) return cachedBranding
  cachedRaw = raw
  cachedBranding = readStoredBranding(storage)
  return cachedBranding
}

// ---------------------------------------------------------------------------------------------
// Enlaces del <head> (manifiesto, iconos de Apple, colores y favicon). Todo sale de la clave validada.
// ---------------------------------------------------------------------------------------------

export const GENERIC_FAVICON_URL = '/icons/default-32.png'
const GENERIC_APPLE_ICON_URL = '/icons/default-apple-180.png'

export function buildManifestUrl(appKey: string): string | null {
  return isValidAppKey(appKey) ? `${env.apiBaseUrl}/public/pwa/${appKey}/manifest.webmanifest` : null
}

/** Icono del taller (`favicon-32.png`, `apple-touch-icon.png`…), o null si no hay logo o la clave es inválida. */
export function buildIconUrl(
  branding: Pick<AppBranding, 'appKey' | 'logoVersion' | 'hasLogo'>,
  file: 'favicon-32.png' | 'apple-touch-icon.png',
): string | null {
  if (!branding.hasLogo || !isValidAppKey(branding.appKey)) return null
  const version = Number.isInteger(branding.logoVersion) && branding.logoVersion >= 0 ? branding.logoVersion : 0
  return `${env.apiBaseUrl}/public/pwa/${branding.appKey}/icons/${file}?v=${version}`
}

export function normalizeThemeColor(value: string | null | undefined): string {
  return value && THEME_COLOR_PATTERN.test(value) ? value.toUpperCase() : DEFAULT_THEME_COLOR
}

/**
 * Crea o actualiza un `<link>`/`<meta>` del `<head>`. Los atributos se ponen ANTES de insertarlo:
 * Chrome no cuenta para la instalación un `<link rel=manifest>` que entra sin `rel` y lo recibe
 * después («Page has no manifest <link> URL»). Si cambia el `href` de un `<link>`, se sustituye
 * por uno nuevo (otro taller) en lugar de mutarlo.
 */
function upsertHead(
  doc: Document,
  tag: 'link' | 'meta',
  selector: string,
  attrs: Record<string, string>,
): void {
  const current = doc.head.querySelector<HTMLElement>(selector)
  if (current && !(tag === 'link' && current.getAttribute('href') !== attrs.href)) {
    for (const [name, value] of Object.entries(attrs)) current.setAttribute(name, value)
    return
  }
  const element = doc.createElement(tag)
  element.setAttribute('data-app-branding', '')
  for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, value)
  current?.remove()
  doc.head.appendChild(element)
}

function setIcon(doc: Document, href: string) {
  upsertHead(doc, 'link', 'link[rel="icon"]', { rel: 'icon', type: 'image/png', href })
}

/** Enlaza la marca del taller en el <head>. No hace nada si la marca es inválida. */
export function applyBrandingLinks(
  branding: AppBranding,
  themeColor?: string | null,
  doc: Document = document,
): void {
  const valid = parseBranding(branding)
  const manifestUrl = valid ? buildManifestUrl(valid.appKey) : null
  if (!valid || !manifestUrl) return
  const meta = (name: string, content: string) =>
    upsertHead(doc, 'meta', `meta[name="${name}"]`, { name, content })

  upsertHead(doc, 'link', 'link[rel="manifest"]', { rel: 'manifest', href: manifestUrl })
  upsertHead(doc, 'link', 'link[rel="apple-touch-icon"]', {
    rel: 'apple-touch-icon',
    href: buildIconUrl(valid, 'apple-touch-icon.png') ?? GENERIC_APPLE_ICON_URL,
  })
  meta('apple-mobile-web-app-title', truncateChars(valid.appShortName ?? valid.appName, SHORT_NAME_MAX_LENGTH))
  meta('apple-mobile-web-app-capable', 'yes')
  meta('mobile-web-app-capable', 'yes')
  meta('apple-mobile-web-app-status-bar-style', 'default')
  meta('theme-color', normalizeThemeColor(themeColor))
  setIcon(doc, buildIconUrl(valid, 'favicon-32.png') ?? GENERIC_FAVICON_URL)
}

/** Quita los enlaces del taller y deja el favicon genérico. */
export function removeBrandingLinks(doc: Document = document): void {
  doc
    .querySelectorAll(
      [
        'link[rel="manifest"]',
        'link[rel="apple-touch-icon"]',
        'meta[name="apple-mobile-web-app-title"]',
        'meta[name="apple-mobile-web-app-capable"]',
        'meta[name="mobile-web-app-capable"]',
        'meta[name="apple-mobile-web-app-status-bar-style"]',
        'meta[name="theme-color"]',
      ].join(','),
    )
    .forEach((element) => element.remove())
  setIcon(doc, GENERIC_FAVICON_URL)
}

/** ¿El primer icono del manifiesto es del taller (con logo) y no uno genérico? Solo como booleano. */
export function manifestHasLogo(manifest: { icons?: unknown }): boolean {
  const icons = manifest.icons
  if (!Array.isArray(icons) || icons.length === 0) return false
  const first = icons[0] as { src?: unknown } | null
  return typeof first?.src === 'string' && first.src.startsWith(PUBLIC_PWA_PREFIX)
}
