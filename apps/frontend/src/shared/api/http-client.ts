import { env } from '@/shared/config/env'
import { getToken } from '@/shared/lib/storage'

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
  const response = await performRequest(path, options)
  const text = await response.text()
  const payload = text ? (safeJsonParse(text) ?? text) : undefined

  if (!response.ok) {
    const message = extractPayloadMessage(payload) || `Request failed with status ${response.status}`
    throw new ApiError(message, response.status, payload)
  }

  return (payload as T) ?? ({} as T)
}

export async function httpBlobRequest(path: string, options: RequestOptions = {}): Promise<Blob> {
  const response = await performRequest(path, options)

  if (!response.ok) {
    const text = await response.text()
    const payload = text ? (safeJsonParse(text) ?? text) : undefined
    const message = extractPayloadMessage(payload) || `Request failed with status ${response.status}`
    throw new ApiError(message, response.status, payload)
  }

  return response.blob()
}

async function performRequest(path: string, options: RequestOptions) {
  const { auth = true, body, headers, ...rest } = options

  const requestHeaders = new Headers(headers)
  // FormData lo serializa el navegador (multipart con su boundary): ni Content-Type ni JSON.
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData
  if (body !== undefined && !isFormData && !requestHeaders.has('Content-Type')) {
    requestHeaders.set('Content-Type', 'application/json')
  }

  if (auth) {
    const token = getToken()
    if (token) {
      requestHeaders.set('Authorization', `Bearer ${token}`)
    }
  }

  return fetch(`${env.apiBaseUrl}${path}`, {
    ...rest,
    headers: requestHeaders,
    body: body === undefined ? undefined : isFormData ? (body as FormData) : JSON.stringify(body),
  })
}

function safeJsonParse(value: string) {
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

export function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) return extractPayloadMessage(error.payload) || error.message
  if (error instanceof Error) return error.message
  return extractPayloadMessage(error) || 'Error desconocido'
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
