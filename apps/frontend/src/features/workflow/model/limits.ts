/** Longitudes máximas del tablero. Mismo valor que `UpdateWorkOrderColumnDto.name`. */
export const WORKFLOW_LIMITS = {
  columnName: 80,
  /** Aviso por tiempo en el estado (minutos): `STATUS_ALERT_MIN_MINUTES` y `STATUS_ALERT_MAX_MINUTES` del backend (60 días). */
  alertMinMinutes: 5,
  alertMaxMinutes: 60 * 24 * 60,
} as const
