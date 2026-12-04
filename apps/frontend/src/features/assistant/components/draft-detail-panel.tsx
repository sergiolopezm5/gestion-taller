import { useState } from 'react'
import { Info } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ActionList } from '@/features/assistant/components/action-list'
import { DraftStatusBadge } from '@/features/assistant/components/draft-status-badge'
import { RejectDraftModal } from '@/features/assistant/components/reject-draft-modal'
import { useApproveDraft, useDiscardDraft, useRejectDraft } from '@/features/assistant/hooks/use-assistant'
import { useDraftEditor } from '@/features/assistant/hooks/use-draft-editor'
import { assistantErrorMessage } from '@/features/assistant/lib/assistant-errors'
import { appliedToast } from '@/features/assistant/lib/applied-summary'
import { authorRoleLabel, canApprove } from '@/features/assistant/lib/draft-summary'
import type { AssistantDraft } from '@/features/assistant/model/types'
import { useCapacityResources } from '@/features/planning/hooks/use-planning'
import { formatRelativeDateTime } from '@/shared/lib/date-time'
import { SidePanel } from '@/shared/ui/side-panel'
import { ErrorState, LoadingState } from '@/shared/ui/states'
import { useAppAlert } from '@/shared/ui/use-app-alert'
import { useToast } from '@/shared/ui/use-toast'

/**
 * Detalle de un borrador de la bandeja. En «Por aprobar» un administrador corrige las tarjetas
 * y aprueba o rechaza; en «Mis borradores» es de solo lectura (con Descartar si sigue pendiente).
 */
export function DraftDetailPanel({
  draft: initial,
  mode,
  onClose,
  onFinished,
  onGone,
}: {
  draft: AssistantDraft
  mode: 'approval' | 'mine'
  onClose: () => void
  /** El borrador quedó resuelto (aprobado, rechazado o descartado): se cierra y se avisa. */
  onFinished: (message: string) => void
  /** El borrador ya no existe: se retira de la lista. */
  onGone: () => void
}) {
  const [draft, setDraft] = useState(initial)
  const [error, setError] = useState<string | null>(null)
  const [rejectOpen, setRejectOpen] = useState(false)
  const approve = useApproveDraft()
  const reject = useRejectDraft()
  const discard = useDiscardDraft()
  const { confirm } = useAppAlert()
  const toast = useToast()
  const timeZone = useCapacityResources().data?.timeZone

  const editor = useDraftEditor({
    // Las respuestas de PATCH/aprobar no traen el nombre del autor (solo la lista y el detalle): se conserva.
    onDraft: (next) => setDraft((prev) => ({ ...next, authorName: next.authorName ?? prev.authorName })), onGone, onError: setError })
  const approval = mode === 'approval'
  const busy = editor.updating || approve.isPending || reject.isPending || discard.isPending
  const failed = draft.actions.some((action) => action.status === 'FAILED')

  async function handleApprove() {
    const result = await editor.run(() => approve.mutateAsync(draft.id), draft.id)
    if (result?.status === 'APPLIED') {
      toast(appliedToast(result, timeZone) ?? { title: 'Aprobada y aplicada', tone: 'success' })
      onClose()
    }
  }

  async function handleReject(reason: string | undefined) {
    const result = await editor.run(() => reject.mutateAsync({ id: draft.id, reason }), draft.id)
    setRejectOpen(false)
    if (result?.status === 'REJECTED') onFinished('Rechazada. Quien la envió verá el motivo.')
  }

  async function handleDiscard() {
    const accepted = await confirm({
      tone: 'warning',
      title: 'Descartar la orden',
      description: 'La orden no se aplicará y dejará de estar pendiente.',
      confirmAction: { label: 'Descartar', variant: 'destructive' },
    })
    if (!accepted) return
    try {
      await discard.mutateAsync(draft.id)
      onFinished('Orden descartada.')
    } catch (caught) {
      // 404/409: otra persona la resolvió; se cierra y se recarga la lista para ver cómo quedó.
      onFinished(assistantErrorMessage(caught))
    }
  }

  const footer = approval ? (
    <div className="space-y-2">
      {draft.status !== 'PENDING_APPROVAL' ? (
        <p className="text-center text-sm text-muted-foreground">Esta orden ya no está pendiente.</p>
      ) : null}
      <div className="grid grid-cols-2 gap-2">
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="h-12 lg:h-11"
          disabled={busy || draft.status !== 'PENDING_APPROVAL'}
          onClick={() => setRejectOpen(true)}
        >
          Rechazar
        </Button>
        <Button
          type="button"
          size="lg"
          className="h-12 lg:h-11"
          disabled={busy || !canApprove(draft)}
          onClick={() => void handleApprove()}
        >
          {approve.isPending ? 'Aprobando…' : failed ? 'Reintentar' : 'Aprobar'}
        </Button>
      </div>
    </div>
  ) : (
    <div className="grid grid-cols-2 gap-2">
      {draft.status === 'PENDING_APPROVAL' ? (
        <Button type="button" variant="outline" size="lg" className="h-12 lg:h-11" disabled={busy} onClick={() => void handleDiscard()}>
          Descartar
        </Button>
      ) : null}
      <Button
        type="button"
        size="lg"
        className={draft.status === 'PENDING_APPROVAL' ? 'h-12 lg:h-11' : 'col-span-2 h-12 lg:h-11'}
        onClick={onClose}
      >
        Cerrar
      </Button>
    </div>
  )

  return (
    <>
      <SidePanel
        open
        onOpenChange={(next) => {
          if (!next) onClose()
        }}
        title={approval ? 'Revisar orden' : 'Detalle de la orden'}
        description={
          approval
            ? 'Corrige lo que haga falta y aprueba o rechaza.'
            : 'Así quedó lo que dictaste.'
        }
        footer={footer}
      >
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-3 text-sm">
            <p className="min-w-0 text-muted-foreground">
              {formatRelativeDateTime(draft.createdAt)}
              {approval ? ` · ${draft.authorName ?? 'Autor desconocido'} (${authorRoleLabel(draft.authorRole)})` : ''}
            </p>
            <DraftStatusBadge status={draft.status} />
          </div>

          <div className="space-y-1">
            <p className="text-sm font-medium">{approval ? 'Ha dicho' : 'Dijiste'}</p>
            <p className="rounded-control border bg-muted/40 p-3 text-sm">{draft.transcript}</p>
          </div>

          {draft.status === 'REJECTED' ? (
            <p className="rounded-surface border border-destructive/30 bg-destructive/5 p-3 text-sm" role="status">
              {draft.rejectReason ? `Rechazada: ${draft.rejectReason}` : 'Un administrador la rechazó sin indicar motivo.'}
            </p>
          ) : null}

          {draft.notice ? (
            <p className="flex gap-2 rounded-surface border bg-info/10 p-3 text-sm" role="status">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-info" aria-hidden="true" />
              {draft.notice}
            </p>
          ) : null}

          <ActionList
            actions={draft.actions}
            disabled={!approval || busy || draft.status !== 'PENDING_APPROVAL'}
            rejectReason={draft.rejectReason}
            onPatch={(actionKey, resolved, onInlineError) => void editor.patch(draft, actionKey, resolved, onInlineError)}
            onNavigate={onClose}
          />

          {busy ? <LoadingState label="Guardando…" /> : null}
          {error ? <ErrorState message={error} /> : null}
        </div>
      </SidePanel>

      {approval ? (
        <RejectDraftModal
          open={rejectOpen}
          submitting={reject.isPending}
          onOpenChange={setRejectOpen}
          onSubmit={(reason) => void handleReject(reason)}
        />
      ) : null}
    </>
  )
}
