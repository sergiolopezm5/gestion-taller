import type { DraftAction, PatchJob, ResolvedPatch } from '@/features/assistant/model/types'

/** Mismos límites que el backend (`ResolvedPatchDto`). */
export const LIMITS = {
  minMinutes: 1,
  maxMinutes: 2400,
  minQuantity: 0.001,
  maxQuantity: 9999,
  maxDecimals: 3,
  maxLine: 120,
  minJobs: 1,
  maxJobs: 10,
} as const

export const UNITS = ['ud', 'L', 'ml', 'kg', 'g', 'm'] as const
export type AssistantUnit = (typeof UNITS)[number]

const UNIT_LABELS: Record<AssistantUnit, string> = {
  ud: 'unidades',
  L: 'litros',
  ml: 'mililitros',
  kg: 'kilos',
  g: 'gramos',
  m: 'metros',
}

export function isAssistantUnit(value: unknown): value is AssistantUnit {
  return typeof value === 'string' && (UNITS as readonly string[]).includes(value)
}

export function unitLabel(unit: string): string {
  return isAssistantUnit(unit) ? `${unit} · ${UNIT_LABELS[unit]}` : unit
}

export type Validated<T> = { ok: true; value: T } | { ok: false; error: string }

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error })

/** Minutos enteros entre 1 y 2.400. */
export function validateMinutes(value: number | null | undefined): Validated<number> {
  if (value === null || value === undefined || !Number.isFinite(value)) return fail('Indica el tiempo.')
  if (!Number.isInteger(value)) return fail('El tiempo debe ser en minutos enteros.')
  if (value < LIMITS.minMinutes) return fail('El tiempo mínimo es 1 minuto.')
  if (value > LIMITS.maxMinutes) return fail('El tiempo máximo es 40 horas (2.400 minutos).')
  return { ok: true, value }
}

/** Cantidad escrita a mano: coma decimal (o punto si no parece de miles), 3 decimales como máximo. */
export function parseQuantity(text: string): Validated<number> {
  const raw = text.trim().replace(/\s+/g, '')
  // «1.500» puede ser mil quinientos o uno y medio: en España el decimal es la coma.
  if (/^\d{1,4}\.\d{3}$/.test(raw)) return fail('Escribe los decimales con coma, por ejemplo 1,5.')
  const clean = raw.replace(',', '.')
  if (!clean) return fail('Indica la cantidad.')
  if (!/^\d+(\.\d+)?$/.test(clean)) return fail('Escribe un número, por ejemplo 4 o 1,5.')
  const decimals = clean.split('.')[1]?.length ?? 0
  if (decimals > LIMITS.maxDecimals) return fail('La cantidad admite 3 decimales como máximo.')
  const value = Number(clean)
  if (value < LIMITS.minQuantity) return fail('La cantidad mínima es 0,001.')
  if (value > LIMITS.maxQuantity) return fail('La cantidad máxima es 9.999.')
  return { ok: true, value }
}

/** Texto de una sola línea, de 1 a 120 caracteres. */
export function validateLine(text: string, what = 'El texto'): Validated<string> {
  const value = text.trim()
  if (!value) return fail(`${what} no puede estar vacío.`)
  if (/[\r\n]/.test(value)) return fail(`${what} debe ir en una sola línea.`)
  if (value.length > LIMITS.maxLine) return fail(`${what} admite ${LIMITS.maxLine} caracteres como máximo.`)
  return { ok: true, value }
}

/** Lista de trabajos de una OT nueva: de 1 a 10, cada uno con nombre y minutos válidos. */
export function validateJobs(jobs: ReadonlyArray<{ name: string; estimatedMinutes: number | null }>): Validated<PatchJob[]> {
  if (jobs.length < LIMITS.minJobs) return fail('Añade al menos un trabajo.')
  if (jobs.length > LIMITS.maxJobs) return fail(`Una orden admite ${LIMITS.maxJobs} trabajos como máximo.`)
  const out: PatchJob[] = []
  for (const [index, job] of jobs.entries()) {
    const name = validateLine(job.name, `El nombre del trabajo ${index + 1}`)
    if (!name.ok) return name
    const minutes = validateMinutes(job.estimatedMinutes)
    if (!minutes.ok) return fail(`Trabajo ${index + 1}: ${minutes.error}`)
    out.push({ name: name.value, estimatedMinutes: minutes.value })
  }
  return { ok: true, value: out }
}

// ---------------------------------------------------------------- lectura de `resolved`

export function resolvedNumber(action: Pick<DraftAction, 'resolved'>, key: string): number | null {
  const raw = action.resolved?.[key]
  const value = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() ? Number(raw) : NaN
  return Number.isFinite(value) ? value : null
}

export interface JobView {
  name: string
  estimatedMinutes: number | null
}

/** Trabajos de una OT nueva (`resolved.services`); minutos `null` si falta el dato. */
export function readJobs(action: Pick<DraftAction, 'resolved'>): JobView[] {
  const raw = action.resolved?.services
  if (!Array.isArray(raw)) return []
  return raw.map((item) => {
    const record = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>
    const minutes = typeof record.estimatedMinutes === 'number' ? record.estimatedMinutes : null
    return { name: typeof record.name === 'string' ? record.name : '', estimatedMinutes: minutes }
  })
}

// ---------------------------------------------------------------- construcción del PATCH

/** Solo se manda lo que cambió: devuelve `null` si el valor nuevo es el que ya hay. */
export function laborMinutesPatch(action: Pick<DraftAction, 'resolved'>, minutes: number): ResolvedPatch | null {
  return resolvedNumber(action, 'minutes') === minutes ? null : { minutes }
}

export function laborNewServicePatch(action: Pick<DraftAction, 'resolved'>, name: string): ResolvedPatch | null {
  return action.resolved?.newServiceName === name ? null : { newServiceName: name }
}

export function materialQuantityPatch(action: Pick<DraftAction, 'resolved'>, quantity: number): ResolvedPatch | null {
  return resolvedNumber(action, 'quantity') === quantity ? null : { quantity }
}

export function materialUnitPatch(action: Pick<DraftAction, 'resolved'>, unit: string): ResolvedPatch | null {
  return action.resolved?.unit === unit ? null : { unit }
}

/** La etiqueta de un material «pendiente de pedir» (placeholder). */
export function placeholderLabelPatch(action: Pick<DraftAction, 'resolved'>, label: string): ResolvedPatch | null {
  return action.resolved?.placeholderLabel === label ? null : { isPlaceholder: true, placeholderLabel: label }
}

/** Los trabajos se mandan siempre completos (el backend los sustituye); `null` si no cambia nada. */
export function jobsPatch(action: Pick<DraftAction, 'resolved'>, jobs: PatchJob[]): ResolvedPatch | null {
  const current = readJobs(action)
  const same =
    current.length === jobs.length &&
    current.every((job, index) => job.name === jobs[index].name && job.estimatedMinutes === jobs[index].estimatedMinutes)
  return same ? null : { jobs }
}

const DOUBT_STRING_FIELDS = [
  'workOrderId',
  'workOrderServiceId',
  'workOrderServiceLaborId',
  'timeEntryId',
  'serviceId',
  'inventoryItemId',
  'unit',
  'vehicleId',
] as const

/** PATCH al elegir una opción de una duda; `null` si el campo no es de los que se corrigen con un id. */
export function doubtPatch(field: string, optionId: string): ResolvedPatch | null {
  return (DOUBT_STRING_FIELDS as readonly string[]).includes(field) ? ({ [field]: optionId } as ResolvedPatch) : null
}

/** ¿Falta este campo? (duda `MISSING` o `MULTIPLE` sin elegir). */
export function doubtOn(action: Pick<DraftAction, 'doubts'>, field: string) {
  return action.doubts.find((doubt) => doubt.field === field) ?? null
}
