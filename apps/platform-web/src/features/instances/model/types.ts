import type { StatusMeta } from '@/shared/ui/status-badge'

export type InstanceType = 'SAAS' | 'DEDICATED'
export type InstanceStatus = 'PENDING_REGISTRATION' | 'ACTIVE' | 'SUSPENDED' | 'DELETED'

export const INSTANCE_STATUS: Record<InstanceStatus, StatusMeta> = {
  PENDING_REGISTRATION: { label: 'Pendiente de registro', tone: 'info' },
  ACTIVE: { label: 'Activa', tone: 'success' },
  SUSPENDED: { label: 'Suspendida', tone: 'warning' },
  DELETED: { label: 'Dada de baja', tone: 'neutral' },
}

export const INSTANCE_TYPE_LABEL: Record<InstanceType, string> = {
  SAAS: 'SaaS',
  DEDICATED: 'Dedicada',
}

export type Instance = {
  id: string
  name: string
  type: InstanceType
  status: InstanceStatus
  clientId: string | null
  client?: { id: string; name: string } | null
  timezone: string
  updateDeadlineDays: number
  updateWindow: string
  hasRegistrationToken: boolean
  registrationTokenExpiresAt: string | null
  hasKey?: boolean
  keyRotationPending?: boolean
  keyRotationRequestedAt?: string | null
  openAlerts?: number
  currentVersion?: string | null
  lastContactAt?: string | null
  /** Solo en la ficha. */
  lastContactIp?: string | null
  /** Solo en la ficha. Lo envía la instancia: se pinta siempre como texto. */
  lastReportedState?: ReportedState | null
  /** Solo en la ficha: talleres por estado. */
  tenantCounts?: Partial<Record<string, number>>
  statusReason: string | null
  statusChangedAt: string | null
  deletedAt: string | null
  createdAt: string
  updatedAt: string
}

export type DedicatedInstanceInput = {
  name: string
  clientId: string
  timezone?: string
  updateDeadlineDays?: number
  updateWindow?: string
  /** Solo se envía si es OWNER o distinto del predeterminado. */
  planId?: string
}

export type SaasInstanceInput = Omit<DedicatedInstanceInput, 'clientId' | 'planId'>

export type InstanceEditInput = {
  name?: string
  timezone?: string
  updateDeadlineDays?: number
  updateWindow?: string
}

export type CreatedLicense = { id: string; planCode: string } | null
export type InstanceCreated = { instance: Instance; secret?: string; license?: CreatedLicense }
export type SecretResult = { secret: string; expiresAt: string }
export type KeyRevokeResult = SecretResult & { instance: Instance }
export type KeyRevokeInput = { reason: string; confirmName?: string }

/**
 * Estado que informa la instancia en su latido (`lastReportedState`, contrato v1). Todo es
 * opcional y los enums son `string`: una versión futura del contrato puede traer valores nuevos.
 */
export type ReportedState = {
  reportedAt?: string
  contractVersion?: number | string
  appVersion?: string
  mode?: string
  lastApplied?: { seq?: number; iat?: number }
  health?: { backend?: string; db?: string; updater?: string }
  backup?: { lastOkAt?: string }
  disk?: { freeMb?: number }
  update?: { deploymentId?: string; state?: string; step?: string; error?: string }
}

export type InstanceAlert = {
  id: string
  type: string
  detail: string | null
  createdAt: string
  resolvedAt: string | null
}

export const HEALTH_STATUS: Record<string, StatusMeta> = {
  ok: { label: 'Correcto', tone: 'success' },
  degraded: { label: 'Degradado', tone: 'warning' },
  down: { label: 'Caído', tone: 'danger' },
  unknown: { label: 'Desconocido', tone: 'neutral' },
}

export const UPDATE_STATE: Record<string, StatusMeta> = {
  PENDING: { label: 'Pendiente', tone: 'info' },
  DOWNLOADING: { label: 'Descargando', tone: 'info' },
  APPLYING: { label: 'Aplicando', tone: 'info' },
  SUCCEEDED: { label: 'Completada', tone: 'success' },
  ROLLED_BACK: { label: 'Revertida', tone: 'warning' },
  FAILED: { label: 'Fallida', tone: 'danger' },
}

export const UPDATE_STEP: Record<string, string> = {
  DOWNLOAD: 'Descarga',
  VERIFY: 'Verificación',
  BACKUP: 'Copia de seguridad',
  MIGRATE: 'Migración',
  SWITCH: 'Cambio de versión',
  HEALTH: 'Comprobación de salud',
  CLEANUP: 'Limpieza',
}

export const UPDATE_ERROR: Record<string, string> = {
  HEALTH_TIMEOUT: 'No arrancó a tiempo',
  MIGRATION_FAILED: 'Falló la migración',
  BACKUP_FAILED: 'Falló la copia de seguridad',
  VERIFY_FAILED: 'Falló la verificación de la imagen',
  DOWNLOAD_FAILED: 'Falló la descarga',
  DISK_FULL: 'Disco lleno',
  UNKNOWN: 'Error desconocido',
}

export const INSTANCE_MODE: Record<string, string> = {
  dedicated: 'Dedicada',
  saas: 'SaaS',
}

export const ALERT_TYPE: Record<string, string> = {
  SEQ_REGRESSION: 'El estado aplicado retrocede',
  MULTIPLE_ORIGINS: 'Contacto desde varias IP',
  UNKNOWN_TENANT_REF: 'Taller desconocido',
  KEY_ROTATION_STALE: 'Rotación de clave sin completar',
}

/** Etiqueta en español; un valor que no conocemos se muestra tal cual (compatibilidad hacia delante). */
export function enumLabel(labels: Record<string, string>, value: unknown): string {
  if (typeof value !== 'string') return '—'
  return Object.hasOwn(labels, value) ? labels[value] : value
}

/** Igual que `enumLabel`, con tono: lo desconocido va en neutro. */
export function enumStatus(labels: Record<string, StatusMeta>, value: unknown): StatusMeta {
  if (typeof value !== 'string') return { label: '—', tone: 'neutral' }
  return Object.hasOwn(labels, value) ? labels[value] : { label: value, tone: 'neutral' }
}

/** Texto informado por la instancia: solo cadenas y números; cualquier otra cosa no se pinta. */
export function reportedText(value: unknown): string | null {
  if (typeof value === 'string') return value
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return null
}

/** Sin contacto: más de 45 minutos (3 latidos de 15 min). Misma regla que `/overview` en platform-api. */
export const NO_CONTACT_MS = 45 * 60_000

/** Registrada (con clave), activa o suspendida, y sin latido en los últimos 45 minutos. */
export function isWithoutContact(
  instance: Pick<Instance, 'status' | 'hasKey' | 'lastContactAt'>,
  now = Date.now(),
): boolean {
  if (instance.status !== 'ACTIVE' && instance.status !== 'SUSPENDED') return false
  if (!instance.hasKey) return false
  if (!instance.lastContactAt) return true
  const last = new Date(instance.lastContactAt).getTime()
  return Number.isNaN(last) || now - last > NO_CONTACT_MS
}

export const UPDATE_WINDOW_PATTERN = /^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$/

export function isValidUpdateWindow(value: string): boolean {
  if (!UPDATE_WINDOW_PATTERN.test(value)) return false
  const [start, end] = value.split('-')
  return start !== end
}
