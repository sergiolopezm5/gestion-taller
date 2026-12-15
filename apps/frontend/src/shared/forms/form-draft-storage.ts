/**
 * Borradores de formularios en `localStorage` (T-0080, D-429): una clave por taller, usuario y
 * formulario, con caducidad de 24 h. Módulo puro: no depende de React. Nunca guarda tokens.
 */
export const DRAFT_PREFIX = 'gt-draft:'
export const DRAFT_VERSION = 1
export const DRAFT_TTL_MS = 24 * 60 * 60 * 1000

/** Campos que jamás se guardan aunque un formulario los incluyera por error. */
const FORBIDDEN_KEY = /token|password|secret|authorization/i

export type DraftScope = {
  tenantId: string
  userId: string
  form: string
  /** Distingue borradores del mismo formulario (p. ej. la cita que se recibe). */
  scopeId?: string
}

export type DraftPayload = {
  v: number
  schema: number
  tenantId: string
  userId: string
  savedAt: number
  values: Record<string, unknown>
  meta?: Record<string, unknown>
  /** La firma no cupo en el almacenamiento: al recuperar hay que firmar de nuevo. */
  signatureDropped?: boolean
}

export type WriteResult = 'saved' | 'saved-without-signature' | 'blocked' | 'failed'

let writesBlocked = false

/** Tras «Cerrar sesión» no se escribe ningún borrador hasta el siguiente login (como `pausedByLogout`). */
export function blockDraftWrites() {
  writesBlocked = true
}

export function unblockDraftWrites() {
  writesBlocked = false
}

export function draftWritesBlocked() {
  return writesBlocked
}

function store(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export function draftKey({ tenantId, userId, form, scopeId }: DraftScope) {
  return `${DRAFT_PREFIX}v${DRAFT_VERSION}:${tenantId}:${userId}:${form}${scopeId ? `:${scopeId}` : ''}`
}

function remove(key: string) {
  try {
    store()?.removeItem(key)
  } catch {
    // Almacenamiento no disponible: no hay nada que borrar.
  }
}

/** Devuelve el borrador vigente de ese usuario y taller; si no cuadra, caducó o está roto, lo borra. */
export function readDraft(scope: DraftScope, schema: number, now = Date.now()): DraftPayload | null {
  const key = draftKey(scope)
  let raw: string | null = null
  try {
    raw = store()?.getItem(key) ?? null
  } catch {
    return null
  }
  if (raw === null) return null
  try {
    const parsed = JSON.parse(raw) as Partial<DraftPayload> | null
    const valid =
      parsed !== null &&
      typeof parsed === 'object' &&
      parsed.v === DRAFT_VERSION &&
      parsed.schema === schema &&
      parsed.userId === scope.userId &&
      parsed.tenantId === scope.tenantId &&
      typeof parsed.savedAt === 'number' &&
      now - parsed.savedAt <= DRAFT_TTL_MS &&
      parsed.savedAt <= now + 60_000 &&
      typeof parsed.values === 'object' &&
      parsed.values !== null
    if (valid) return parsed as DraftPayload
  } catch {
    // JSON corrupto: se borra abajo.
  }
  remove(key)
  return null
}

/** Quita los campos prohibidos y deja solo los permitidos (si se indican). */
export function pickDraftValues(values: Record<string, unknown>, fields?: readonly string[]) {
  const out: Record<string, unknown> = {}
  for (const [name, value] of Object.entries(values)) {
    if (FORBIDDEN_KEY.test(name)) continue
    if (fields && !fields.includes(name)) continue
    out[name] = value
  }
  return out
}

function isQuotaError(error: unknown) {
  return (
    error instanceof DOMException &&
    (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED' || error.code === 22)
  )
}

function trySet(key: string, payload: DraftPayload): 'ok' | 'quota' | 'error' {
  try {
    store()?.setItem(key, JSON.stringify(payload))
    return store() ? 'ok' : 'error'
  } catch (error) {
    return isQuotaError(error) ? 'quota' : 'error'
  }
}

/**
 * Guarda el borrador. Con la cuota llena purga los caducados y reintenta; si sigue sin caber,
 * guarda sin la firma (`signatureField`) y lo marca (D-442). Si aun así falla, no hay borrador.
 */
export function writeDraft(
  scope: DraftScope,
  schema: number,
  data: { values: Record<string, unknown>; meta?: Record<string, unknown>; fields?: readonly string[]; signatureField?: string },
  now = Date.now(),
): WriteResult {
  if (writesBlocked || !store()) return 'blocked'
  const key = draftKey(scope)
  const payload: DraftPayload = {
    v: DRAFT_VERSION,
    schema,
    tenantId: scope.tenantId,
    userId: scope.userId,
    savedAt: now,
    values: pickDraftValues(data.values, data.fields),
    ...(data.meta ? { meta: data.meta } : {}),
  }
  let result = trySet(key, payload)
  if (result === 'quota') {
    purgeExpiredDrafts(now)
    result = trySet(key, payload)
  }
  if (result === 'ok') return 'saved'
  if (result === 'quota' && data.signatureField && payload.values[data.signatureField]) {
    const without = { ...payload, values: { ...payload.values, [data.signatureField]: null }, signatureDropped: true }
    if (trySet(key, without) === 'ok') return 'saved-without-signature'
  }
  console.warn('No se ha podido guardar el borrador del formulario en este dispositivo.')
  return 'failed'
}

export function clearDraft(scope: DraftScope) {
  remove(draftKey(scope))
}

function draftKeys(): string[] {
  const storage = store()
  if (!storage) return []
  const keys: string[] = []
  try {
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i)
      if (key?.startsWith(DRAFT_PREFIX)) keys.push(key)
    }
  } catch {
    return []
  }
  return keys
}

/** Borra todos los borradores del usuario en este taller (cerrar sesión). */
export function clearUserDrafts(tenantId: string, userId: string) {
  const prefix = `${DRAFT_PREFIX}v${DRAFT_VERSION}:${tenantId}:${userId}:`
  for (const key of draftKeys()) {
    if (key.startsWith(prefix)) remove(key)
  }
}

/** Borra los borradores caducados o ilegibles de cualquier usuario. */
export function purgeExpiredDrafts(now = Date.now()) {
  for (const key of draftKeys()) {
    let expired = true
    try {
      const parsed = JSON.parse(store()?.getItem(key) ?? 'null') as Partial<DraftPayload> | null
      expired = !parsed || typeof parsed.savedAt !== 'number' || now - parsed.savedAt > DRAFT_TTL_MS
    } catch {
      expired = true
    }
    if (expired) remove(key)
  }
}

/**
 * Al entrar (login o arranque con sesión): borra los caducados y los de otros talleres de este navegador
 * (security, T-0080). Los de otros usuarios del mismo taller se quedan: su sesión pudo caducar sola (D-429).
 */
export function purgeDraftsOnSignIn(tenantId: string, now = Date.now()) {
  purgeExpiredDrafts(now)
  const ownTenant = `${DRAFT_PREFIX}v${DRAFT_VERSION}:${tenantId}:`
  for (const key of draftKeys()) {
    if (!key.startsWith(ownTenant)) remove(key)
  }
}
