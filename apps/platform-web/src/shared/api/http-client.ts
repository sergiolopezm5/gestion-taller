import { env } from '@/shared/config/env'

export class ApiError extends Error {
  status: number
  code?: string
  retryAfter?: number
  payload?: unknown

  constructor(message: string, status: number, payload?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.payload = payload
    if (payload && typeof payload === 'object') {
      const candidate = payload as Record<string, unknown>
      if (typeof candidate.code === 'string') this.code = candidate.code
      if (typeof candidate.retryAfter === 'number') this.retryAfter = candidate.retryAfter
    }
  }
}

export const REAUTH_REQUIRED = 'REAUTH_REQUIRED'

export function isReauthRequired(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403 && error.code === REAUTH_REQUIRED
}

type RequestOptions = Omit<RequestInit, 'body' | 'credentials'> & {
  body?: unknown
}

/**
 * Única puerta de salida hacia la API de la plataforma. Cookie de sesión del
 * mismo origen (HttpOnly, no se lee desde JS) y cabecera anti-CSRF en los
 * métodos que modifican datos.
 */
export async function httpRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { body, headers, method = 'GET', ...rest } = options
  const requestHeaders = new Headers(headers)
  if (body !== undefined && !requestHeaders.has('Content-Type')) {
    requestHeaders.set('Content-Type', 'application/json')
  }
  if (method.toUpperCase() !== 'GET') {
    requestHeaders.set('X-Platform-Request', '1')
  }

  const response = await fetch(`${env.apiBaseUrl}${path}`, {
    ...rest,
    method,
    credentials: 'same-origin',
    headers: requestHeaders,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })

  const text = await response.text()
  const payload = text ? (safeJsonParse(text) ?? text) : undefined

  if (!response.ok) {
    throw new ApiError(extractPayloadMessage(payload) || defaultMessage(response.status), response.status, payload)
  }

  return (payload as T) ?? ({} as T)
}

function safeJsonParse(value: string) {
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

function extractPayloadMessage(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null
  const message = (payload as Record<string, unknown>).message
  if (typeof message === 'string') return message
  if (Array.isArray(message) && message.length > 0) return String(message[0])
  return null
}

function defaultMessage(status: number) {
  if (status === 401) return 'Tu sesión ha caducado. Vuelve a iniciar sesión.'
  if (status === 403) return 'No tienes permiso para hacer esto.'
  if (status === 429) return 'Demasiados intentos. Espera un momento y vuelve a probar.'
  return 'No se ha podido completar la operación. Inténtalo de nuevo.'
}

function waitText(seconds?: number) {
  if (typeof seconds !== 'number' || seconds <= 0) return ''
  if (seconds < 60) return ` Vuelve a intentarlo en ${Math.ceil(seconds)} s.`
  return ` Vuelve a intentarlo en ${Math.ceil(seconds / 60)} min.`
}

/** Mensaje en español y accionable para mostrar a la persona. Siempre se pinta como texto. */
export function getErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) {
    return 'No se ha podido completar la operación. Inténtalo de nuevo.'
  }
  switch (error.code) {
    case 'ACCOUNT_LOCKED':
      return `Cuenta bloqueada temporalmente por demasiados intentos.${waitText(error.retryAfter)}`
    case 'TOTP_INVALID':
      return 'El código no es correcto. Escribe el código actual de tu aplicación (cambia cada 30 segundos) e inténtalo de nuevo.'
    case 'CURRENT_PASSWORD_INVALID':
      return 'La contraseña actual no es correcta. Revísala e inténtalo de nuevo.'
    case 'PASSWORD_CHANGE_REQUIRED':
      return 'Debes cambiar la contraseña temporal antes de continuar.'
  }
  if (error.status === 429) {
    return `Demasiados intentos.${waitText(error.retryAfter) || ' Espera un momento y vuelve a probar.'}`
  }
  if (error.status === 409) {
    const pending = (error.payload as { pending?: { instances?: unknown; tenants?: unknown } } | undefined)?.pending
    if (pending && typeof pending.instances === 'number' && typeof pending.tenants === 'number') {
      return `${error.message} Pendientes: ${pending.instances} instancias y ${pending.tenants} talleres sin dar de baja.`
    }
  }
  if (error.status === 423) return `${error.message}${waitText(error.retryAfter)}`
  return error.message
}
