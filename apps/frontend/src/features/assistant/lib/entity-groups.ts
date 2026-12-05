import { actionEntities } from '@/features/assistant/lib/entity-fallback'
import { actionTypeLabel, isEditableAction } from '@/features/assistant/lib/draft-rules'
import { hasEntityEditor } from '@/features/assistant/lib/entity-editable'
import type { DraftAction, DraftEntity } from '@/features/assistant/model/types'

export interface EntityGroup {
  action: DraftAction
  /** Cabecera con el nombre de la acción: solo si hay más de una acción con datos. */
  title: string | null
  /** Primero lo dicho, por posición en la frase; después lo deducido, en el orden del backend. */
  entities: DraftEntity[]
}

/** Orden de la lista de una acción: SAID por posición y luego INFERRED. */
export function sortEntities(entities: ReadonlyArray<DraftEntity>): DraftEntity[] {
  const said = entities.filter((e) => e.source === 'SAID' && e.start !== null).sort((a, b) => (a.start as number) - (b.start as number))
  const inferred = entities.filter((e) => !(e.source === 'SAID' && e.start !== null))
  return [...said, ...inferred]
}

/**
 * Lista de datos agrupada por acción. Las acciones bloqueadas no tienen datos que revisar. En solo
 * lectura no salen las filas vacías («Añadir nota», «Sin mecánico»…): nadie puede rellenarlas.
 */
export function groupEntities(actions: ReadonlyArray<DraftAction>, readOnly = false): EntityGroup[] {
  const groups = actions
    .filter((action) => action.status !== 'BLOCKED')
    .map((action) => ({
      action,
      entities: sortEntities(actionEntities(action).filter((entity) => !(readOnly && entity.empty))),
    }))
    .filter((group) => group.entities.length > 0)
  return groups.map((group) => ({
    ...group,
    title: groups.length > 1 ? actionTypeLabel(group.action.type) : null,
  }))
}

/** Primer dato pendiente que se puede corregir (acción editable y con editor): una duda antes que un aviso. `null` si no hay. */
export function firstPendingEntity(groups: ReadonlyArray<EntityGroup>): DraftEntity | null {
  const editable = groups
    .filter((group) => isEditableAction(group.action))
    .flatMap((group) => group.entities.filter((entity) => hasEntityEditor(group.action, entity.kind)))
  return editable.find((e) => e.status === 'DOUBT') ?? editable.find((e) => e.status === 'WARNING') ?? null
}
