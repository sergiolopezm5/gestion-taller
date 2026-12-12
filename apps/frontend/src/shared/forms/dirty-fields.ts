/**
 * `true` si algún valor de `dirtyFields` de react-hook-form es `true`, a cualquier profundidad.
 * Los arrays editados por `Controller` dejan un árbol con `false` en lo que no cambió: preguntar
 * solo por `dirtyFields.lines` no basta.
 */
export function hasDirtyFields(value: unknown): boolean {
  if (value === true) return true
  if (Array.isArray(value)) return value.some(hasDirtyFields)
  if (value && typeof value === 'object') return Object.values(value).some(hasDirtyFields)
  return false
}
