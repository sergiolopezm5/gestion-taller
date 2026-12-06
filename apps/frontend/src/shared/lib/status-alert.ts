/** Formato y cálculo del aviso por tiempo en estado (T-0033). Lógica pura. */

export type StatusAlert = {
  overdue: boolean
  minutesInStatus: number
  limitMinutes: number | null
  overdueMinutes: number
}

const FINAL_STATUSES = ['DELIVERED', 'CANCELLED']

export function isFinalStatus(status: string) {
  return FINAL_STATUSES.includes(status)
}

/** «45 min», «3 h», «3 h 20 min», «2 d 4 h». */
export function formatMinutesShort(min: number) {
  const total = Math.max(0, Math.round(min))
  if (total < 60) return `${total} min`
  const days = Math.floor(total / 1440)
  const hours = Math.floor((total % 1440) / 60)
  const minutes = total % 60
  if (days > 0) return hours > 0 ? `${days} d ${hours} h` : `${days} d`
  return minutes > 0 ? `${hours} h ${minutes} min` : `${hours} h`
}

/** «3 h 20 min · límite 3 h». */
export function formatStatusAlert(alert: Pick<StatusAlert, 'minutesInStatus' | 'limitMinutes'>) {
  const base = formatMinutesShort(alert.minutesInStatus)
  return alert.limitMinutes == null ? base : `${base} · límite ${formatMinutesShort(alert.limitMinutes)}`
}

/**
 * Recalcula la alerta con la hora actual del tablero, para que la insignia
 * aparezca al cruzar el límite sin esperar al refresco. Sin límite: sin alerta.
 */
export function liveStatusAlert(
  card: { statusChangedAt: string; statusAlert?: StatusAlert | null },
  now: Date,
): StatusAlert | null {
  const limit = card.statusAlert?.limitMinutes ?? null
  if (limit == null) return null
  const since = new Date(card.statusChangedAt).getTime()
  if (Number.isNaN(since)) return null
  const elapsedMs = Math.max(0, now.getTime() - since)
  const minutesInStatus = Math.floor(elapsedMs / 60000)
  // Igual que el backend: alerta al superar el límite (en ms), no al alcanzarlo.
  const overdue = elapsedMs > limit * 60000
  return { overdue, minutesInStatus, limitMinutes: limit, overdueMinutes: overdue ? minutesInStatus - limit : 0 }
}

export function countAlerts(
  cards: Array<{ statusChangedAt: string; statusAlert?: StatusAlert | null }>,
  now: Date,
) {
  return cards.reduce((sum, card) => sum + (liveStatusAlert(card, now)?.overdue ? 1 : 0), 0)
}
