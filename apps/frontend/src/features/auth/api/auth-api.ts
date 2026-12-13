import { httpRequest } from '@/shared/api/http-client'
import type { LoginDto, LoginResponse, MeResponse } from '@/features/auth/model/types'

export function loginRequest(payload: LoginDto) {
  return httpRequest<LoginResponse>('/auth/login', {
    method: 'POST',
    body: payload,
    auth: false,
  })
}

export function getMeRequest() {
  return httpRequest<MeResponse>('/me')
}

/** Revoca la sesión en el servidor y borra la cookie. Responde 204 siempre; quien llama ignora los errores. */
export function logoutRequest() {
  return httpRequest<unknown>('/auth/logout', { method: 'POST', auth: false })
}
