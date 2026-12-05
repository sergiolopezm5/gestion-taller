import { EntityBadge } from '@/shared/ui/entity-badge'
import { hasEntityEditor } from '@/features/assistant/lib/entity-editable'
import { entityAriaLabel, entityKindInfo } from '@/features/assistant/lib/entity-kinds'
import { segmentTranscript } from '@/features/assistant/lib/entity-segments'
import { isEditableAction } from '@/features/assistant/lib/draft-rules'
import type { DraftAction } from '@/features/assistant/model/types'

/**
 * La frase completa (sin «Ver más») con los datos entendidos como badges en línea. Cada badge muestra
 * lo que se dijo, o el valor nuevo si se corrigió, y abre su control en la lista de debajo. Sin
 * posiciones (borrador antiguo, acción sin `entities`) la frase sale como texto plano.
 */
export function TranscriptBadges({
  transcript,
  actions,
  openId,
  readOnly,
  onOpen,
}: {
  transcript: string
  actions: ReadonlyArray<DraftAction>
  openId: string | null
  /** El borrador ya no se corrige aquí: los badges no son botones. */
  readOnly?: boolean
  onOpen: (entityId: string, element: HTMLElement) => void
}) {
  const segments = segmentTranscript(transcript, actions)
  return (
    <p className="break-words rounded-control border bg-muted/40 p-3 text-sm leading-8 [overflow-wrap:anywhere]">
      {segments.length === 0
        ? transcript
        : segments.map((segment) => {
            if (segment.type === 'text') return <span key={`t${segment.start}`}>{segment.text}</span>
            const { entity, action } = segment
            const editable = !readOnly && isEditableAction(action) && hasEntityEditor(action, entity.kind)
            const state = entity.status === 'DOUBT' ? 'doubt' : entity.status === 'WARNING' ? 'warning' : 'ok'
            return (
              <EntityBadge
                key={entity.id}
                tone={entityKindInfo(entity.kind).tone}
                icon={entityKindInfo(entity.kind).icon}
                value={entity.edited && entity.label ? entity.label : segment.text}
                state={state}
                edited={entity.edited}
                expanded={editable ? openId === entity.id : undefined}
                onPress={editable ? (element) => onOpen(entity.id, element) : undefined}
                ariaLabel={entityAriaLabel(entity, editable)}
              />
            )
          })}
    </p>
  )
}
