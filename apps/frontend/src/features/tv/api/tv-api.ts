import { httpRequest } from '@/shared/api/http-client'
import type { DisplayScreen, DisplayScreenTheme, TvPayload } from '@/features/tv/model/types'

export function getDisplayScreensRequest() {
  return httpRequest<DisplayScreen[]>('/display-screens')
}

export function createDisplayScreenRequest(name: string) {
  return httpRequest<DisplayScreen>('/display-screens', { method: 'POST', body: { name } })
}

export function regenerateDisplayScreenRequest(id: string) {
  return httpRequest<DisplayScreen>(`/display-screens/${id}/regenerate`, { method: 'POST' })
}

export function updateDisplayScreenRequest(
  id: string,
  payload: { name?: string; theme?: DisplayScreenTheme; sizeInches?: number | null },
) {
  return httpRequest<DisplayScreen>(`/display-screens/${id}`, { method: 'PATCH', body: payload })
}

export function revokeDisplayScreenRequest(id: string) {
  return httpRequest<{ success: true }>(`/display-screens/${id}`, { method: 'DELETE' })
}

/** Endpoint público: no envía la sesión del usuario. */
export function getTvTodayRequest(token: string) {
  return httpRequest<TvPayload>(`/display/${encodeURIComponent(token)}/today`, { auth: false })
}

export function tvUrlFor(token: string) {
  return `${window.location.origin}/tv/${token}`
}
