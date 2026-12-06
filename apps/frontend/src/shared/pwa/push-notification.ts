import { CONTROL_OR_BACKSLASH, safeInternalPath } from './safe-internal-path'

/**
 * Lo que hace el service worker con un `push` y con un clic en el aviso (spec §7.1, SEC-39).
 * Módulo puro: lo importa `src/sw.ts` y lo prueba Vitest.
 */

export const PUSH_BADGE = '/icons/badge-72.png'
const DEFAULT_ICON = '/icons/default-192.png'
const TEXT_MAX = 120
const TAG_MAX = 64
const ICON_PREFIXES = ['/api/public/pwa/', '/icons/']

export type PushNotificationSpec = {
  title: string
  options: {
    body: string
    tag?: string
    icon: string
    badge: string
    data: { url: string }
  }
}

/** Nunca un push sin aviso: Chrome e iOS penalizan al origen que lo hace. */
export const GENERIC_NOTIFICATION: PushNotificationSpec = {
  title: 'Gestión Taller',
  options: {
    body: 'Tienes un aviso nuevo',
    icon: DEFAULT_ICON,
    badge: PUSH_BADGE,
    data: { url: '/' },
  },
}

function isText(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= max
}

function safeIcon(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 512 || CONTROL_OR_BACKSLASH.test(value)) return undefined
  if (!value.startsWith('/') || value.startsWith('//')) return undefined
  // El prefijo se comprueba sobre la ruta ya normalizada: `/icons/../x` no pasa.
  let url: URL
  try {
    url = new URL(value, 'https://app.invalid')
  } catch {
    return undefined
  }
  if (url.origin !== 'https://app.invalid') return undefined
  if (!ICON_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) return undefined
  return `${url.pathname}${url.search}`
}

/** Valida el JSON del aviso (`v: 1`). Cualquier fallo → aviso genérico. */
export function notificationFromPayload(payload: unknown): PushNotificationSpec {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return GENERIC_NOTIFICATION
  const data = payload as Record<string, unknown>
  if (data.v !== 1) return GENERIC_NOTIFICATION
  if (!isText(data.title, TEXT_MAX) || !isText(data.body, TEXT_MAX)) return GENERIC_NOTIFICATION
  if (data.tag !== undefined && !isText(data.tag, TAG_MAX)) return GENERIC_NOTIFICATION

  return {
    title: data.title,
    options: {
      body: data.body,
      ...(data.tag !== undefined ? { tag: data.tag as string } : {}),
      icon: safeIcon(data.icon) ?? DEFAULT_ICON,
      badge: PUSH_BADGE,
      data: { url: safeInternalPath(data.url) },
    },
  }
}

/** `event.data` del `push`: sin datos o con JSON roto → aviso genérico. */
export function notificationFromPushData(data: { json(): unknown } | null | undefined): PushNotificationSpec {
  if (!data) return GENERIC_NOTIFICATION
  try {
    return notificationFromPayload(data.json())
  } catch {
    return GENERIC_NOTIFICATION
  }
}

/** URL del aviso al tocarlo: se valida otra vez (`data` puede venir de otra versión del SW). */
export function notificationTargetUrl(data: unknown): string {
  const url = data && typeof data === 'object' ? (data as { url?: unknown }).url : undefined
  return safeInternalPath(url)
}

/**
 * Ventana a la que llevar el aviso: del mismo origen y nunca una TV (`/tv/*`). Prefiere la que
 * tiene el foco. `null` → hay que abrir una nueva.
 */
export function pickWindowClient<T extends { url: string; focused?: boolean }>(
  clients: readonly T[],
  origin: string,
): T | null {
  const candidates = clients.filter((client) => {
    try {
      const url = new URL(client.url)
      return url.origin === origin && !url.pathname.startsWith('/tv/')
    } catch {
      return false
    }
  })
  return candidates.find((client) => client.focused) ?? candidates[0] ?? null
}
