import { ApiError, getErrorMessage } from '@/shared/api/http-client'
import type { PushKind } from '@/shared/pwa/push-api'
import type { PushState } from '@/shared/pwa/push-state'

/** Textos de «Avisos» en `/cuenta/app` (spec §4.4). */

export const PUSH_KIND_COPY: Record<PushKind, { label: string; description: string }> = {
  ASSISTANT_APPROVAL_PENDING: {
    label: 'Borradores por aprobar',
    description: 'Cuando alguien deja un borrador del asistente pendiente de aprobación.',
  },
  ASSISTANT_RESULT: {
    label: 'Mis borradores del asistente',
    description: 'Cuando aprueban o rechazan un borrador tuyo.',
  },
  MECHANIC_ASSIGNMENT: {
    label: 'Trabajos asignados',
    description: 'Cuando te asignan una OT, un trabajo o una cita.',
  },
  STATUS_TIME_ALERT: {
    label: 'Alertas de tiempo en estado',
    description: 'Cuando una OT supera el tiempo previsto en su columna.',
  },
}

/** Mensaje de cada estado que no deja activar los avisos; `null` si se puede activar o ya están. */
export function pushStateMessage(state: PushState): string | null {
  switch (state) {
    case 'unsupported':
      return 'Este navegador no permite avisos.'
    case 'ios-needs-install':
      return 'Instala la app y ábrela desde el icono para activar los avisos.'
    case 'denied':
      return 'Has bloqueado los avisos. Actívalos en los ajustes del navegador o del móvil.'
    default:
      return null
  }
}

export type PushAction = 'enable' | 'test' | 'preferences' | 'devices'

/** Errores de la API de push (T-0037) con un mensaje claro. */
export function pushErrorMessage(error: unknown, action: PushAction): string {
  if (error instanceof ApiError) {
    if (error.status === 503) return 'Los avisos no están configurados en el servidor.'
    if (error.status === 429) {
      return action === 'test'
        ? 'Has enviado varios avisos de prueba seguidos. Espera un minuto y vuelve a probar.'
        : 'Demasiados intentos seguidos. Espera un minuto y vuelve a probar.'
    }
    if (error.status === 401) return 'Tu sesión ha caducado. Vuelve a iniciar sesión.'
    if (error.status === 400 && action === 'enable') return 'Este navegador usa un servicio de avisos no admitido.'
    if (error.status === 409) return 'Este dispositivo ya está dado de alta con otro usuario. Vuelve a probar.'
  }
  if (error instanceof DOMException && error.name === 'NotAllowedError') {
    return 'El navegador no ha dejado activar los avisos. Revisa el permiso en sus ajustes.'
  }
  if (action === 'enable') return getErrorMessage(error) || 'No se han podido activar los avisos.'
  return getErrorMessage(error)
}

export function testResultMessage(sent: number): string {
  if (sent === 0) return 'No tienes ningún dispositivo con los avisos activados.'
  return sent === 1 ? 'Aviso de prueba enviado a 1 dispositivo.' : `Aviso de prueba enviado a ${sent} dispositivos.`
}
