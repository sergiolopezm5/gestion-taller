import type { DraftAction, DraftEntity, PatchHandler, ResolvedPatch } from '@/features/assistant/model/types'

/** Lo que recibe el editor de un dato: la acción, el dato y cómo mandar una corrección. */
export interface EntityEditorProps {
  action: DraftAction
  entity: DraftEntity
  /** Todos los datos de la acción (el editor de la matrícula decide si pinta el contacto). */
  entities: ReadonlyArray<DraftEntity>
  /** Solo lectura: la acción ya no se edita o el panel está ocupado. */
  locked: boolean
  onPatch: PatchHandler
}

/** Manda un `patch` de siempre (los de `draft-edits`, `appointment-edits` y `target-edits`) si hay algo que cambiar. */
export function sender(action: DraftAction, onPatch: PatchHandler) {
  return (patch: ResolvedPatch | null) => {
    if (patch) onPatch(action.key, patch)
  }
}
