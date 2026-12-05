import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ActionList } from '@/features/assistant/components/action-list'
import { EntityList } from '@/features/assistant/components/entity-list'
import { TranscriptBadges } from '@/features/assistant/components/transcript-badges'
import { firstPendingEntity, groupEntities } from '@/features/assistant/lib/entity-groups'
import type { AssistantDraft, PatchHandler } from '@/features/assistant/model/types'

/**
 * Bloque de revisión de una orden: la frase con sus datos marcados, la lista de datos con su
 * control en línea y las tarjetas de acción. Un único dato abierto a la vez, compartido entre la
 * frase y la lista; con una duda o aviso pendiente, el primero se abre solo. Lo usan el panel del
 * asistente y la bandeja de borradores.
 */
export function DraftReview({
  draft,
  heading,
  readOnly,
  busy,
  onPatch,
  onNavigate,
  between,
  headingActions,
}: {
  draft: AssistantDraft
  /** Título sobre la frase («Has dicho»). */
  heading: string
  /** El borrador no se corrige aquí: badges sin botón y tarjetas bloqueadas. */
  readOnly?: boolean
  /** Hay una petición en curso: los controles se bloquean un momento. */
  busy?: boolean
  onPatch: PatchHandler
  onNavigate?: () => void
  /** Avisos que van entre la frase y la lista. */
  between?: ReactNode
  /** Botones de icono en la línea del título (volver a hablar, corregir texto). */
  headingActions?: ReactNode
}) {
  const groups = useMemo(() => groupEntities(draft.actions, readOnly), [draft.actions, readOnly])
  // `undefined` = sin decidir: se abre el primer dato pendiente. `null` = el usuario lo cerró.
  const [choice, setChoice] = useState<string | null | undefined>(undefined)
  const [userOpened, setUserOpened] = useState(false)
  const opener = useRef<HTMLElement | null>(null)
  const rows = useRef(new Map<string, HTMLElement>())
  const listRef = useRef<HTMLDivElement>(null)
  const previous = useRef<{ id: string; kind: string } | null>(null)
  const closedByUser = useRef(false)

  const pending = readOnly ? null : firstPendingEntity(groups)
  const wanted = choice === undefined ? (pending?.id ?? null) : choice
  const openId = !readOnly && groups.some((group) => group.entities.some((entity) => entity.id === wanted)) ? wanted : null

  const openKind = openId ? (groups.flatMap((group) => group.entities).find((entity) => entity.id === openId)?.kind ?? null) : null

  // Si el dato abierto desaparece tras una corrección (no porque se cerrara), el foco pasa a la fila
  // nueva del mismo tipo o, si no la hay, a la lista: no se pierde en el documento.
  useEffect(() => {
    const before = previous.current
    previous.current = openId && openKind ? { id: openId, kind: openKind } : null
    if (!before || openId) return
    if (closedByUser.current) {
      closedByUser.current = false
      return
    }
    const sameKind = groups.flatMap((group) => group.entities).find((entity) => entity.kind === before.kind && entity.id !== before.id)
    ;(sameKind ? rows.current.get(sameKind.id) : null)?.focus()
    if (!sameKind) listRef.current?.focus()
  }, [openId, openKind, groups])

  const open = useCallback(
    (entityId: string, element: HTMLElement) => {
      if (openId === entityId) closedByUser.current = true
      opener.current = element
      setUserOpened(true)
      setChoice(openId === entityId ? null : entityId)
    },
    [openId],
  )

  const close = useCallback(() => {
    const target = opener.current ?? (openId ? rows.current.get(openId) : undefined) ?? null
    closedByUser.current = true
    setChoice(null)
    setUserOpened(false)
    opener.current = null
    // Tras cerrar el panel, el foco vuelve al badge que lo abrió.
    requestAnimationFrame(() => target?.focus())
  }, [openId])

  const register = useCallback((entityId: string, element: HTMLElement | null) => {
    if (element) rows.current.set(entityId, element)
    else rows.current.delete(entityId)
  }, [])

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <div className="flex min-h-11 items-center justify-between gap-2 lg:min-h-0">
          <p className="text-sm font-medium">{heading}</p>
          {headingActions ? <div className="flex shrink-0 items-center gap-1">{headingActions}</div> : null}
        </div>
        <TranscriptBadges transcript={draft.transcript} actions={draft.actions} openId={openId} readOnly={readOnly} onOpen={open} />
      </div>

      {between}

      <EntityList
        transcript={draft.transcript}
        groups={groups}
        openId={openId}
        readOnly={readOnly}
        busy={busy}
        userOpened={userOpened}
        onOpen={open}
        onClose={close}
        onPatch={onPatch}
        registerRow={register}
        containerRef={listRef}
      />

      <ActionList
        actions={draft.actions}
        disabled={Boolean(busy) || Boolean(readOnly)}
        rejectReason={draft.rejectReason}
        onPatch={onPatch}
        onNavigate={onNavigate}
      />
    </div>
  )
}
