import { ApiError, httpRequest } from '@/shared/api/http-client'
import type {
  LoginResponse,
  SessionUser,
  TwoFactorEnableResponse,
  TwoFactorSetup,
} from '@/features/auth/model/types'

export function login(input: { email: string; password: string }) {
  return httpRequest<LoginResponse>('/auth/login', { method: 'POST', body: input })
}

export function verifyTotp(input: { code: string } | { recoveryCode: string }) {
  return httpRequest<unknown>('/auth/totp', { method: 'POST', body: input })
}

export function changePassword(input: { currentPassword: string; newPassword: string }) {
  return httpRequest<unknown>('/auth/password', { method: 'POST', body: input })
}

export function getTwoFactorSetup() {
  return httpRequest<TwoFactorSetup>('/auth/2fa/setup', { method: 'POST' })
}

export function enableTwoFactor(input: { code: string }) {
  return httpRequest<TwoFactorEnableResponse>('/auth/2fa/enable', { method: 'POST', body: input })
}

/** Devuelve null si no hay sesión (401) para que el guard redirija sin lanzar. */
export async function getMe(): Promise<SessionUser | null> {
  try {
    return await httpRequest<SessionUser>('/auth/me')
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null
    throw error
  }
}

export function reauth(input: { code: string }) {
  return httpRequest<unknown>('/auth/reauth', { method: 'POST', body: input })
}

export function logout() {
  return httpRequest<unknown>('/auth/logout', { method: 'POST' })
}

export function logoutAll() {
  return httpRequest<unknown>('/auth/logout-all', { method: 'POST' })
}
