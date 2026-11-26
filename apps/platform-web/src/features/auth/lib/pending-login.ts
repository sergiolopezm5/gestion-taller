/**
 * Estado del paso de login en curso (no es secreto: solo orienta la pantalla).
 * Vive en sessionStorage para sobrevivir a una recarga durante el alta del 2FA.
 */
const KEY = 'platform.pending-login'

export type PendingLogin = {
  next: 'totp' | 'setup'
  mustChangePassword: boolean
}

export function savePendingLogin(value: PendingLogin) {
  window.sessionStorage.setItem(KEY, JSON.stringify(value))
}

export function readPendingLogin(): PendingLogin | null {
  try {
    const raw = window.sessionStorage.getItem(KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<PendingLogin>
    if (parsed.next !== 'totp' && parsed.next !== 'setup') return null
    return { next: parsed.next, mustChangePassword: Boolean(parsed.mustChangePassword) }
  } catch {
    return null
  }
}

export function clearPendingLogin() {
  window.sessionStorage.removeItem(KEY)
}
