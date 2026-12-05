import { useEffect, useId, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { EntityEditor } from '@/features/assistant/components/entity-editor'
import { isEditableAction } from '@/features/assistant/lib/draft-rules'
import { doubtOfEntity, doubtPrompt } from '@/features/assistant/lib/entity-doubt'
import { hasEntityEditor } from '@/features/assistant/lib/entity-editable'
import type { EntityGroup } from '@/features/assistant/lib/entity-groups'
import { entityAriaLabel, entityEditorTitle, entityKindInfo, entityValue } from '@/features/assistant/lib/entity-kinds'
import type { DraftEntity, PatchHandler } from '@/features/assistant/model/types'
import { EntityBadge } from '@/shared/ui/entity-badge'

/**
 * Lista de datos entendidos, agrupada por acción (con cabecera solo si hay más de una). Cada fila
 * despliega justo debajo, como un acordeón, el control del dato con «Listo» (D-231); solo uno a la
 * vez, el mismo estado que los badges de la frase. Al cerrar, el foco vuelve al badge que lo abrió.
 */
export function EntityList({
  transcript,
  groups,
  openId,
  readOnly,
  busy,
  userOpened,
  onOpen,
  onClose,
  onPatch,
  registerRow,
  containerRef,
}: {
  /** La frase original: de ahí sale lo que se dijo de un dato corregido. */
  transcript: string
  groups: ReadonlyArray<EntityGroup>
  openId: string | null
  readOnly?: boolean
  /** Hay una petición en curso: los controles se bloquean pero el panel no se cierra. */
  busy?: boolean
  /** El panel se abrió por una pulsación (no solo): el foco pasa a él. */
  userOpened: boolean
  onOpen: (entityId: string, element: HTMLElement) => void
  onClose: () => void
  onPatch: PatchHandler
  registerRow: (entityId: string, element: HTMLElement | null) => void
  /** El contenedor de la lista: el foco cae aquí si el dato abierto desaparece. */
  containerRef: React.Ref<HTMLDivElement>
}) {
  const panelId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const found = groups
    .flatMap((group) => group.entities.map((entity) => ({ group, entity })))
    .find(
      (item) =>
        item.entity.id === openId && isEditableAction(item.group.action) && hasEntityEditor(item.group.action, item.entity.kind),
    )

  const foundId = found?.entity.id ?? null
  useEffect(() => {
    if (foundId && userOpened) panelRef.current?.focus()
  }, [foundId, userOpened])

  // Escape con el foco en el panel lo cierra (y no cierra también el panel lateral del asistente).
  useEffect(() => {
    if (!foundId) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !panelRef.current?.contains(document.activeElement)) return
      event.stopPropagation()
      event.preventDefault()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [foundId, onClose])

  if (groups.length === 0) return null

  const row = (group: EntityGroup, entity: DraftEntity) => {
    const info = entityKindInfo(entity.kind)
    const interactive = !readOnly && isEditableAction(group.action) && hasEntityEditor(group.action, entity.kind)
    const doubt = doubtOfEntity(group.action, entity)
    const said = entity.edited && entity.start !== null && entity.end !== null ? transcript.slice(entity.start, entity.end) : null
    const badge = (
      <EntityBadge
        ref={(element) => registerRow(entity.id, element)}
        variant="row"
        tone={info.tone}
        icon={info.icon}
        kindLabel={info.label}
        value={entityValue(entity)}
        state={entity.status === 'DOUBT' ? 'doubt' : entity.status === 'WARNING' ? 'warning' : 'ok'}
        doubtText={doubtPrompt(doubt)}
        edited={entity.edited}
        inferred={entity.source === 'INFERRED' && !entity.empty}
        said={said}
        expanded={interactive ? openId === entity.id : undefined}
        controlsId={interactive ? panelId : undefined}
        onPress={interactive ? (element) => onOpen(entity.id, element) : undefined}
        ariaLabel={entityAriaLabel(entity, interactive)}
      />
    )
    return (
      <div key={entity.id}>
        {badge}
        {found && found.entity.id === entity.id && found.group.action.key === group.action.key ? (
          <div
            ref={panelRef}
            id={panelId}
            tabIndex={-1}
            role="group"
            aria-label={entityEditorTitle(found.entity)}
            className="space-y-3 border-t bg-muted/40 p-3 focus-visible:outline-none"
          >
            <EntityEditor
              key={found.entity.id}
              action={found.group.action}
              entity={found.entity}
              entities={found.group.entities}
              locked={Boolean(busy)}
              onPatch={onPatch}
            />
            <Button type="button" className="min-h-11 w-full lg:min-h-0" onClick={onClose}>
              Listo
            </Button>
          </div>
        ) : null}
      </div>
    )
  }

  return (
    <div ref={containerRef} tabIndex={-1} className="overflow-hidden rounded-surface border bg-card focus-visible:outline-none">
      <div className="divide-y">
        {groups.map((group) => (
          <div key={group.action.key}>
            {group.title ? (
              <p className="border-b bg-muted/50 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{group.title}</p>
            ) : null}
            <div className="divide-y">{group.entities.map((entity) => row(group, entity))}</div>
          </div>
        ))}
      </div>
    </div>
  )
}
