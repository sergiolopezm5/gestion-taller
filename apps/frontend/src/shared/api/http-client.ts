import { env } from '@/shared/config/env'
import { getAccessToken } from '@/shared/api/access-token'
import { CSRF_HEADER, CSRF_VALUE, refreshSession } from '@/shared/api/session-refresh'
import { SESSION_EXPIRED_MESSAGE, expireSession } from '@/shared/api/session-expiry'

/** 401 cuya renovación falló por algo pasajero (429, 5xx, red): la sesión no se cierra. */
export const SESSION_RENEW_FAILED_MESSAGE = 'No hemos podido renovar tu sesión. Inténtalo de nuevo en unos segundos.'

export class ApiError extends Error {
  status: number
  payload?: unknown

  constructor(message: string, status: number, payload?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.payload = payload
  }
}

type RequestOptions = Omit<RequestInit, 'body'> & {
  body?: unknown
  auth?: boolean
}

export async function httpRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { response, sentToken, transient } = await sendWithRefresh(path, options)
  const text = await response.text()
  const payload = text ? (safeJsonParse(text) ?? text) : undefined

  if (!response.ok) throw toApiError(response.status, payload, sentToken, transient)

  return (payload as T) ?? ({} as T)
}

export async function httpBlobRequest(path: string, options: RequestOptions = {}): Promise<Blob> {
  const { response, sentToken, transient } = await sendWithRefresh(path, options)

  if (!response.ok) {
    const text = await response.text()
    const payload = text ? (safeJsonParse(text) ?? text) : undefined
    throw toApiError(response.status, payload, sentToken, transient)
  }

  return response.blob()
}

/**
 * Un 401 con sesión (se envió token) es una sesión caducada o revocada: se cierra (una sola vez) y
 * el error lleva el aviso en español. Sin token (`auth: false`: login, TV, manifiesto) un 401 es
 * otra cosa (credenciales malas, pantalla revocada) y lo trata quien llama.
 */
function toApiError(status: number, payload: unknown, sentToken: string | null, transient = false) {
  if (status === 401 && sentToken) {
    if (transient) return new ApiError(SESSION_RENEW_FAILED_MESSAGE, status, payload)
    expireSession(sentToken)
    return new ApiError(SESSION_EXPIRED_MESSAGE, status, payload)
  }
  const message = extractFieldErrorsMessage(payload) || extractPayloadMessage(payload) || `Request failed with status ${status}`
  return new ApiError(message, status, payload)
}

/**
 * Un 401 con token (T-0064) puede ser solo que el token de acceso (15 min) caducó: se renueva
 * con la cookie de refresh (una sola renovación para todas las peticiones a la vez) y se
 * reintenta UNA vez. Si la renovación dice 401, se cierra la sesión (T-0056); si falla por algo
 * pasajero (429, 5xx, red), se devuelve el error sin cerrar la sesión.
 */
async function sendWithRefresh(path: string, options: RequestOptions) {
  const first = await performRequest(path, options)
  const sent = first.sentToken
  if (first.response.status !== 401 || !sent) return { ...first, transient: false }

  // Si otra petición ya renovó mientras esta volaba, basta con reintentar con el token nuevo.
  const current = getAccessToken()
  if (!current || current === sent) {
    const result = await refreshSession()
    if (result.status === 'unauthorized') {
      expireSession(sent)
      return { ...first, transient: false }
    }
    if (result.status === 'transient') return { ...first, transient: true }
  }
  const retried = await performRequest(path, options)
  return { ...retried, transient: false }
}

async function performRequest(path: string, options: RequestOptions) {
  const { auth = true, body, headers, ...rest } = options

  const requestHeaders = new Headers(headers)
  // FormData lo serializa el navegador (multipart con su boundary): ni Content-Type ni JSON.
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData
  if (body !== undefined && !isFormData && !requestHeaders.has('Content-Type')) {
    requestHeaders.set('Content-Type', 'application/json')
  }

  const sentToken = auth ? getAccessToken() : null
  if (sentToken) {
    requestHeaders.set('Authorization', `Bearer ${sentToken}`)
  }

  // Login, refresh y logout llevan la cookie del refresh y la cabecera anti-CSRF.
  const isAuthRoute = path.startsWith('/auth/')
  if (isAuthRoute) requestHeaders.set(CSRF_HEADER, CSRF_VALUE)

  const response = await fetch(`${env.apiBaseUrl}${path}`, {
    ...rest,
    ...(isAuthRoute ? { credentials: 'include' as const } : {}),
    headers: requestHeaders,
    body: body === undefined ? undefined : isFormData ? (body as FormData) : JSON.stringify(body),
  })
  return { response, sentToken }
}

function safeJsonParse(value: string) {
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

export function getErrorMessage(error: unknown): string {
  // Nunca el «Unauthorized» del servidor (T-0056).
  if (error instanceof ApiError && error.status === 401) {
    return error.message === SESSION_RENEW_FAILED_MESSAGE ? error.message : SESSION_EXPIRED_MESSAGE
  }
  if (error instanceof ApiError) return extractFieldErrorsMessage(error.payload) || extractPayloadMessage(error.payload) || error.message
  if (error instanceof Error) return error.message
  return extractPayloadMessage(error) || 'Error desconocido'
}

/**
 * Un 400 de validación trae `errors[]` con el texto en español de cada campo (D-374): se da el
 * primero y, si hay más, «(y N más)». Es el respaldo de los formularios que aún no pintan el
 * error en su campo (`applyServerErrors`).
 */
function extractFieldErrorsMessage(payload: unknown) {
  if (!payload || typeof payload !== 'object') return null
  const list = (payload as { errors?: unknown }).errors
  if (!Array.isArray(list)) return null
  const messages = list.flatMap((item) => {
    const message = item && typeof item === 'object' ? (item as { message?: unknown }).message : undefined
    return typeof message === 'string' && message.trim() ? [message] : []
  })
  if (messages.length === 0) return null
  return messages.length === 1 ? messages[0] : `${messages[0]} (y ${messages.length - 1} más)`
}

function extractPayloadMessage(payload: unknown) {
  if (!payload || typeof payload !== 'object') return null

  const candidate = payload as Record<string, unknown>
  if (typeof candidate.message === 'string') return candidate.message

  if (Array.isArray(candidate.message) && candidate.message.length > 0) {
    return String(candidate.message[0])
  }

  if (typeof candidate.error === 'string') return candidate.error
  return null
}
