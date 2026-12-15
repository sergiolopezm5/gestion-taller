/**
 * Registro global de formularios abiertos con cambios (T-0080, D-444). Lo alimenta
 * `ResponsiveModal`; «Actualizar» y los avisos push lo consultan para no tirar un formulario a
 * medias: fuerzan el guardado del borrador antes de recargar o navegar.
 */
export type OpenFormEntry = {
  /** Guarda el borrador ya. Sin él, el formulario no tiene borrador y sus cambios se perderían. */
  flush?: () => void
}

const entries = new Set<OpenFormEntry>()

export function registerOpenForm(entry: OpenFormEntry): () => void {
  entries.add(entry)
  return () => {
    entries.delete(entry)
  }
}

export function hasOpenDirtyForms() {
  return entries.size > 0
}

/** Todos los formularios abiertos con cambios tienen borrador. */
export function allHaveDrafts() {
  for (const entry of entries) if (!entry.flush) return false
  return true
}

export function flushAllDrafts() {
  for (const entry of entries) {
    try {
      entry.flush?.()
    } catch {
      // Un borrador que falla no debe impedir recargar ni navegar.
    }
  }
}
