import { ApiError } from '@/shared/api/http-client'

const LOGIN_FAILED_MESSAGE = 'No hemos podido iniciar sesión. Revisa tus datos e inténtalo de nuevo.'

/** Mensaje del error del login. El 429 (T-0042) no dice si la cuenta existe: solo cuánto esperar. */
export function loginErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError) || error.status !== 429) return LOGIN_FAILED_MESSAGE
  const seconds = Number((error.payload as { retryAfterSeconds?: unknown } | undefined)?.retryAfterSeconds)
  if (!Number.isFinite(seconds) || seconds <= 0) return 'Demasiados intentos. Prueba de nuevo en unos minutos.'
  const minutes = Math.ceil(seconds / 60)
  return `Demasiados intentos. Prueba de nuevo en ${minutes} ${minutes === 1 ? 'minuto' : 'minutos'}.`
}
