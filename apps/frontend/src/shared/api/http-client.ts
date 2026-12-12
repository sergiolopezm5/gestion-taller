import { env } from '@/shared/config/env'
import { getToken } from '@/shared/lib/storage'
import { SESSION_EXPIRED_MESSAGE, expireSession } from '@/shared/api/session-expiry'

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
  const { response, sentToken } = await performRequest(path, options)
  const text = await response.text()
  const payload = text ? (safeJsonParse(text) ?? text) : undefined

  if (!response.ok) throw toApiError(response.status, payload, sentToken)

  return (payload as T) ?? ({} as T)
}

export async function httpBlobRequest(path: string, options: RequestOptions = {}): Promise<Blob> {
  const { response, sentToken } = await performRequest(path, options)

  if (!response.ok) {
    const text = await response.text()
    const payload = text ? (safeJsonParse(text) ?? text) : undefined
    throw toApiError(response.status, payload, sentToken)
  }

  return response.blob()
}

/**
 * Un 401 con sesión (se envió token) es una sesión caducada o revocada: se cierra (una sola vez) y
 * el error lleva el aviso en español. Sin token (`auth: false`: login, TV, manifiesto) un 401 es
 * otra cosa (credenciales malas, pantalla revocada) y lo trata quien llama.
 */
function toApiError(status: number, payload: unknown, sentToken: string | null) {
  if (status === 401 && sentToken) {
    expireSession(sentToken)
    return new ApiError(SESSION_EXPIRED_MESSAGE, status, payload)
  }
  const message = extractFieldErrorsMessage(payload) || extractPayloadMessage(payload) || `Request failed with status ${status}`
  return new ApiError(message, status, payload)
}

async function performRequest(path: string, options: RequestOptions) {
  const { auth = true, body, headers, ...rest } = options

  const requestHeaders = new Headers(headers)
  // FormData lo serializa el navegador (multipart con su boundary): ni Content-Type ni JSON.
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData
  if (body !== undefined && !isFormData && !requestHeaders.has('Content-Type')) {
    requestHeaders.set('Content-Type', 'application/json')
  }

  const sentToken = auth ? getToken() : null
  if (sentToken) {
    requestHeaders.set('Authorization', `Bearer ${sentToken}`)
  }

  const response = await fetch(`${env.apiBaseUrl}${path}`, {
    ...rest,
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
  if (error instanceof ApiError && error.status === 401) return SESSION_EXPIRED_MESSAGE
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
