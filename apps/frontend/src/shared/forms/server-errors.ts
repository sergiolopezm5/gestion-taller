import { get } from 'react-hook-form'
import type { FieldValues, Path, UseFormReturn } from 'react-hook-form'
import { ApiError, getErrorMessage } from '@/shared/api/http-client'

/** Un error por campo tal como lo manda el backend en el 400 (`errors[]`). */
export type ServerFieldError = { field: string; constraint?: string; message: string }

/**
 * Cómo se llama en el formulario cada ruta del servidor. Objeto (ruta exacta → ruta) o función
 * (`undefined` = misma ruta). `null` = sin campo: el mensaje va al banner.
 */
export type ServerFieldMap = Record<string, string | null> | ((path: string) => string | null | undefined)

/** Lee `errors[]` del payload de un `ApiError`; `[]` si no es un 400 con ese formato. */
export function readServerFieldErrors(error: unknown): ServerFieldError[] {
  if (!(error instanceof ApiError) || error.status === 401) return []
  const payload = error.payload
  if (!payload || typeof payload !== 'object') return []
  const list = (payload as { errors?: unknown }).errors
  if (!Array.isArray(list)) return []
  return list.flatMap((item): ServerFieldError[] => {
    if (!item || typeof item !== 'object') return []
    const { field, constraint, message } = item as Record<string, unknown>
    if (typeof field !== 'string' || typeof message !== 'string') return []
    return [{ field, constraint: typeof constraint === 'string' ? constraint : undefined, message }]
  })
}

/** `explicit`: el mapa decidió la ruta (aunque sea la misma), así que se da por buena sin comprobar el registro. */
function resolvePath(path: string, fieldMap?: ServerFieldMap): { path: string | null; explicit: boolean } {
  if (!fieldMap) return { path, explicit: false }
  const mapped = typeof fieldMap === 'function' ? fieldMap(path) : path in fieldMap ? fieldMap[path] : undefined
  return mapped === undefined ? { path, explicit: false } : { path: mapped, explicit: mapped !== null }
}

/** «Mensaje» o «Mensaje (y N más)». */
export function summarizeMessages(messages: string[]) {
  const unique = [...new Set(messages)]
  if (unique.length <= 1) return unique[0]
  return `${unique[0]} (y ${unique.length - 1} más)`
}

/**
 * Pone cada error del servidor en su campo (`setError(ruta, { type: 'server', message })`) y
 * devuelve el texto del banner con lo que no tiene campo: `undefined` si todo encontró su sitio.
 * Un campo «existe» si está registrado en el formulario o si `fieldMap` lo manda a una ruta
 * explícita (para los editores controlados, que leen `formState.errors`). Si el error no trae
 * `errors[]` (500, red, 401…), todo va al banner con `getErrorMessage`.
 */
export function applyServerErrors<TFieldValues extends FieldValues>(
  form: UseFormReturn<TFieldValues>,
  error: unknown,
  fieldMap?: ServerFieldMap,
): string | undefined {
  const fieldErrors = readServerFieldErrors(error)
  if (fieldErrors.length === 0) return getErrorMessage(error)

  const unplaced: string[] = []
  for (const item of fieldErrors) {
    const { path, explicit } = resolvePath(item.field, fieldMap)
    const exists = path !== null && (explicit || Boolean(get(form.control._fields, path)))
    if (path === null || !exists) {
      unplaced.push(item.message)
      continue
    }
    form.setError(path as Path<TFieldValues>, { type: 'server', message: item.message })
  }
  return unplaced.length > 0 ? summarizeMessages(unplaced) : undefined
}
