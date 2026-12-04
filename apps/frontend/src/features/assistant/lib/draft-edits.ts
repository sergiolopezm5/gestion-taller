import { formatDecimal } from '@/shared/lib/format'
import type { DraftAction, PatchJob, ResolvedPatch } from '@/features/assistant/model/types'

/** Mismos límites que el backend (`ResolvedPatchDto`). */
export const LIMITS = {
  minMinutes: 1,
  maxMinutes: 2400,
  minQuantity: 0.001,
  maxQuantity: 9999,
  maxDecimals: 3,
  maxLine: 120,
  /** Mano de obra: tarifa en €/h con 2 decimales como máximo. */
  maxRate: 9999.99,
  maxRateDecimals: 2,
  maxLaborNote: 120,
  /** Notas de un fichaje. */
  maxClockNotes: 300,
  minPlate: 2,
  maxPlate: 20,
  maxContactName: 120,
  maxContactPhone: 30,
  maxVehicleText: 60,
  /** Una OT nueva puede ir sin trabajos: el backend crea un «Servicio» de 0 minutos. */
  minJobs: 0,
  maxJobs: 10,
} as const

/** Unidades que admite un material «pendiente de pedir»; en inventario manda la del catálogo. */
export const UNITS = ['ud', 'L', 'cl', 'ml', 'kg', 'g', 'm', 'cm', 'mm'] as const
export type AssistantUnit = (typeof UNITS)[number]

const UNIT_LABELS: Record<AssistantUnit, string> = {
  ud: 'unidades',
  L: 'litros',
  cl: 'centilitros',
  ml: 'mililitros',
  kg: 'kilos',
  g: 'gramos',
  m: 'metros',
  cm: 'centímetros',
  mm: 'milímetros',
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

/**
 * Tarifa en €/h escrita a mano: coma decimal, 2 decimales como máximo, hasta 9.999,99.
 * Vacío es válido y vale `null` (sin tarifa a propósito). Devuelve la cadena para el PATCH (`"45.50"`).
 */
export function parseRate(text: string): Validated<string | null> {
  const raw = text.trim().replace(/\s+/g, '').replace(/€(\/h)?$/i, '')
  if (!raw) return { ok: true, value: null }
  if (/^\d{1,4}\.\d{3}$/.test(raw)) return fail('Escribe los decimales con coma, por ejemplo 45,5.')
  const clean = raw.replace(',', '.')
  if (!/^\d+(\.\d+)?$/.test(clean)) return fail('Escribe un importe, por ejemplo 45 o 45,50.')
  const decimals = clean.split('.')[1]?.length ?? 0
  if (decimals > LIMITS.maxRateDecimals) return fail('La tarifa admite 2 decimales como máximo.')
  const value = Number(clean)
  if (value > LIMITS.maxRate) return fail('La tarifa máxima es 9.999,99 €/h.')
  return { ok: true, value: value.toFixed(2) }
}

/** Texto opcional de una sola línea (vacío es válido y borra el valor). */
export function validateOptionalLine(text: string, max: number, what: string): Validated<string> {
  const value = text.trim()
  if (/[\r\n]/.test(value)) return fail(`${what} debe ir en una sola línea.`)
  if (value.length > max) return fail(`${what} admite ${max} caracteres como máximo.`)
  return { ok: true, value }
}

/** Notas de un fichaje: opcionales, hasta 300 caracteres (admiten varias líneas). */
export function validateClockNotes(text: string): Validated<string> {
  const value = text.trim()
  if (value.length > LIMITS.maxClockNotes) return fail(`Las notas admiten ${LIMITS.maxClockNotes} caracteres como máximo.`)
  return { ok: true, value }
}

/** Matrícula temporal de una OT sin vehículo dado de alta: 2 a 20 caracteres, al menos 2 letras o cifras. */
export function validateTempPlate(text: string): Validated<string> {
  const value = text.trim().toUpperCase()
  if (!value) return fail('Escribe la matrícula.')
  if (value.length < LIMITS.minPlate) return fail('La matrícula necesita 2 caracteres como mínimo.')
  if (value.length > LIMITS.maxPlate) return fail(`La matrícula admite ${LIMITS.maxPlate} caracteres como máximo.`)
  if ((value.match(/[\p{L}\p{N}]/gu) ?? []).length < 2) return fail('La matrícula debe llevar al menos 2 letras o cifras.')
  return { ok: true, value }
}

/** Nombre del contacto temporal (opcional, hasta 120). */
export function validateContactName(text: string): Validated<string> {
  return validateOptionalLine(text, LIMITS.maxContactName, 'El nombre')
}

/** Teléfono del contacto temporal (opcional, hasta 30). */
export function validateContactPhone(text: string): Validated<string> {
  return validateOptionalLine(text, LIMITS.maxContactPhone, 'El teléfono')
}

/** Texto de una sola línea, de 1 a 120 caracteres. */
export function validateLine(text: string, what = 'El texto'): Validated<string> {
  const value = text.trim()
  if (!value) return fail(`${what} no puede estar vacío.`)
  if (/[\r\n]/.test(value)) return fail(`${what} debe ir en una sola línea.`)
  if (value.length > LIMITS.maxLine) return fail(`${what} admite ${LIMITS.maxLine} caracteres como máximo.`)
  return { ok: true, value }
}

/** Lista de trabajos de una OT nueva: de 0 a 10, cada uno con nombre y minutos válidos. */
export function validateJobs(
  jobs: ReadonlyArray<{ name: string; estimatedMinutes: number | null }>,
  minJobs: number = LIMITS.minJobs,
): Validated<PatchJob[]> {
  if (jobs.length < minJobs) return fail(minJobs === 1 ? 'Añade al menos un trabajo.' : `Añade al menos ${minJobs} trabajos.`)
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
  /** De dónde sale el tiempo; `DEFAULT` = 1 h puesta porque la estimación no estaba disponible. */
  source?: string | null
}

/** ¿El tiempo del trabajo es el de por defecto (no dictado ni estimado)? */
export function isDefaultTime(job: Pick<JobView, 'source'>): boolean {
  return job.source === 'DEFAULT'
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

/** Texto de `resolved[key]` aunque esté vacío (`''` si no hay). */
function resolvedString(action: Pick<DraftAction, 'resolved'>, key: string): string {
  const raw = action.resolved?.[key]
  return typeof raw === 'string' ? raw : ''
}

/** Origen de la tarifa de una mano de obra, en palabras; `null` si no hay. */
export function rateSourceLabel(source: unknown): string | null {
  if (source === 'TEMPLATE') return 'De la plantilla'
  if (source === 'TENANT') return 'Tarifa del taller'
  if (source === 'MANUAL') return 'Tecleada'
  return null
}

/** «Dijiste 500 ml → 0,5 L» si el material se convirtió a la unidad del catálogo; si no, `null`. */
export function conversionText(resolved: Record<string, unknown> | null | undefined): string | null {
  const spokenUnit = resolved?.spokenUnit
  const spokenRaw = resolved?.spokenQuantity
  const unit = resolved?.unit
  const quantity = Number(resolved?.quantity)
  const spoken = typeof spokenRaw === 'number' ? spokenRaw : typeof spokenRaw === 'string' ? Number(spokenRaw) : NaN
  if (typeof spokenUnit !== 'string' || !spokenUnit || typeof unit !== 'string' || !unit) return null
  if (!Number.isFinite(spoken) || !Number.isFinite(quantity)) return null
  return `Dijiste ${formatDecimal(spoken, 3)} ${spokenUnit} → ${formatDecimal(quantity, 3)} ${unit}`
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

/** Tarifa de la mano de obra: `null` es «sin tarifa» a propósito. `null` si no cambia. */
export function ratePatch(action: Pick<DraftAction, 'resolved'>, rate: string | null): ResolvedPatch | null {
  const current = action.resolved?.rateSnapshot
  const currentNumber = typeof current === 'string' && current.trim() ? Number(current) : null
  const nextNumber = rate === null ? null : Number(rate)
  return currentNumber === nextNumber ? null : { rateSnapshot: rate }
}

/** Nota de la mano de obra (vacío la borra). */
export function notePatch(action: Pick<DraftAction, 'resolved'>, note: string): ResolvedPatch | null {
  return resolvedString(action, 'note') === note ? null : { note }
}

/** Notas del fichaje (vacío las borra). */
export function clockNotesPatch(action: Pick<DraftAction, 'resolved'>, notes: string): ResolvedPatch | null {
  return resolvedString(action, 'notes') === notes ? null : { notes }
}

/** Matrícula temporal: fijarla quita el vehículo elegido. */
export function tempPlatePatch(action: Pick<DraftAction, 'resolved'>, plate: string): ResolvedPatch | null {
  return resolvedString(action, 'vehiclePlateText') === plate ? null : { vehiclePlateText: plate }
}

/** Marca del vehículo temporal (opcional, hasta 60; vacío la borra). */
export function validateTempBrand(text: string): Validated<string> {
  return validateOptionalLine(text, LIMITS.maxVehicleText, 'La marca')
}

/** Modelo del vehículo temporal (opcional, hasta 60; vacío lo borra). */
export function validateTempModel(text: string): Validated<string> {
  return validateOptionalLine(text, LIMITS.maxVehicleText, 'El modelo')
}

export function tempBrandPatch(action: Pick<DraftAction, 'resolved'>, brand: string): ResolvedPatch | null {
  return resolvedString(action, 'vehicleBrandText') === brand ? null : { vehicleBrandText: brand }
}

export function tempModelPatch(action: Pick<DraftAction, 'resolved'>, model: string): ResolvedPatch | null {
  return resolvedString(action, 'vehicleModelText') === model ? null : { vehicleModelText: model }
}

/** Vehículo del taller elegido en el buscador: fijarlo quita la matrícula temporal. */
export function vehiclePatch(vehicleId: string): ResolvedPatch {
  return { vehicleId }
}

export function contactNamePatch(action: Pick<DraftAction, 'resolved'>, name: string): ResolvedPatch | null {
  return resolvedString(action, 'customerContactName') === name ? null : { customerContactName: name }
}

export function contactPhonePatch(action: Pick<DraftAction, 'resolved'>, phone: string): ResolvedPatch | null {
  return resolvedString(action, 'customerContactPhone') === phone ? null : { customerContactPhone: phone }
}

const DOUBT_STRING_FIELDS = [
  'workOrderId',
  'workOrderServiceId',
  'workOrderServiceLaborId',
  'timeEntryId',
  'serviceId',
  'inventoryItemId',
  'vehicleId',
  'appointmentId',
  'mechanicId',
] as const

/** PATCH al elegir una opción de una duda; `null` si el campo no es de los que se corrigen con un id. */
export function doubtPatch(field: string, optionId: string): ResolvedPatch | null {
  // La duda del hueco se llama `slot`, pero el campo del PATCH es `slotId`.
  if (field === 'slot') return { slotId: optionId }
  return (DOUBT_STRING_FIELDS as readonly string[]).includes(field) ? ({ [field]: optionId } as ResolvedPatch) : null
}

/** ¿Falta este campo? (duda `MISSING` o `MULTIPLE` sin elegir). */
export function doubtOn(action: Pick<DraftAction, 'doubts'>, field: string) {
  return action.doubts.find((doubt) => doubt.field === field) ?? null
}
