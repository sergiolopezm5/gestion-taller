import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { DraftCard } from '@/features/assistant/components/draft-card'
import { DraftDetailPanel } from '@/features/assistant/components/draft-detail-panel'
import { useAssistantPanel } from '@/features/assistant/hooks/assistant-context'
import { useDiscardDraft, useDraftList } from '@/features/assistant/hooks/use-assistant'
import { assistantErrorMessage } from '@/features/assistant/lib/assistant-errors'
import { STATUS_FILTERS } from '@/features/assistant/lib/draft-summary'
import type { AssistantDraft, DraftScope, DraftStatus } from '@/features/assistant/model/types'
import { EmptyState, ErrorState, LoadingState } from '@/shared/ui/states'
import { useAppAlert } from '@/shared/ui/use-app-alert'

const PAGE_SIZE = 10

/** Lista paginada de la bandeja («Mis borradores» o «Por aprobar») con su detalle. */
export function DraftInboxList({ scope }: { scope: DraftScope }) {
  const approval = scope === 'approval'
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState<DraftStatus | 'ALL'>('ALL')
  const [selected, setSelected] = useState<AssistantDraft | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [discardingId, setDiscardingId] = useState<string | null>(null)
  const { open: openPanel } = useAssistantPanel()
  const { confirm } = useAppAlert()
  const discard = useDiscardDraft()

  const list = useDraftList({
    scope,
    ...(approval ? { status: 'PENDING_APPROVAL' as const } : status === 'ALL' ? {} : { status }),
    page,
    pageSize: PAGE_SIZE,
  })
  const items = list.data?.items ?? []
  const totalPages = Math.max(1, Math.ceil((list.data?.total ?? 0) / PAGE_SIZE))

  function openDraft(draft: AssistantDraft) {
    setNotice(null)
    // Un borrador abierto propio se retoma en el panel, con la grabadora y los botones de siempre.
    if (!approval && draft.status === 'OPEN') openPanel({ draftId: draft.id })
    else setSelected(draft)
  }

  async function discardDraft(draft: AssistantDraft) {
    const accepted = await confirm({
      tone: 'warning',
      title: 'Descartar la orden',
      description: 'La orden no se aplicará y se quitará de tus borradores.',
      confirmAction: { label: 'Descartar', variant: 'destructive' },
    })
    if (!accepted) return
    setDiscardingId(draft.id)
    setNotice(null)
    try {
      await discard.mutateAsync(draft.id)
    } catch (caught) {
      // 404/409: ya no se puede descartar (caducó o cambió); se recarga para ver cómo quedó.
      setNotice(assistantErrorMessage(caught))
      void list.refetch()
    } finally {
      setDiscardingId(null)
    }
  }

  const detail = selected ? (
    <DraftDetailPanel
      key={selected.id}
      draft={selected}
      mode={approval ? 'approval' : 'mine'}
      onClose={() => {
        setSelected(null)
        // Pudo cambiar mientras estaba abierto (otro administrador lo resolvió, una recarga por 409).
        void list.refetch()
      }}
      onFinished={(message) => {
        setSelected(null)
        setNotice(message)
        void list.refetch()
      }}
      onGone={() => {
        setSelected(null)
        setNotice('Esa orden ya no existe. He actualizado la lista.')
        void list.refetch()
      }}
    />
  ) : null

  return (
    <div className="space-y-3">
      {approval ? null : (
        <div className="max-w-xs space-y-1">
          <Label htmlFor="assistant-status-filter" className="text-xs text-muted-foreground">
            Estado
          </Label>
          <Select
            id="assistant-status-filter"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as DraftStatus | 'ALL')
              setPage(1)
            }}
          >
            {STATUS_FILTERS.map((filter) => (
              <option key={filter.value} value={filter.value}>
                {filter.label}
              </option>
            ))}
          </Select>
        </div>
      )}

      {notice ? (
        <p className="rounded-surface border bg-muted/40 p-3 text-sm" role="status">
          {notice}
        </p>
      ) : null}

      {list.isPending ? (
        <LoadingState label="Cargando las órdenes…" />
      ) : list.isError ? (
        <ErrorState
          message={assistantErrorMessage(list.error)}
          action={
            <Button type="button" variant="outline" className="h-11 lg:h-9" onClick={() => void list.refetch()}>
              Reintentar
            </Button>
          }
        />
      ) : items.length === 0 ? (
        approval ? (
          <EmptyState title="No hay nada pendiente" subtitle="Cuando alguien envíe una orden a aprobar, aparecerá aquí." />
        ) : (
          <EmptyState
            title="No hay órdenes que mostrar"
            subtitle={status === 'ALL' ? 'Dicta una orden con el micrófono y aparecerá aquí.' : 'Prueba con otro estado.'}
          />
        )
      ) : (
        <div className="space-y-2">
          {items.map((draft) => (
            <DraftCard
              key={draft.id}
              draft={draft}
              showAuthor={approval}
              canDiscard={!approval && (draft.status === 'OPEN' || draft.status === 'PENDING_APPROVAL')}
              discarding={discardingId === draft.id}
              onOpen={() => openDraft(draft)}
              onDiscard={() => void discardDraft(draft)}
            />
          ))}
        </div>
      )}

      {list.data && totalPages > 1 ? (
        <div className="flex items-center justify-between gap-2">
          <Button type="button" variant="outline" className="h-11 lg:h-9" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Anterior
          </Button>
          <span className="text-sm text-muted-foreground">
            Página {page} de {totalPages}
          </span>
          <Button
            type="button"
            variant="outline"
            className="h-11 lg:h-9"
            disabled={page >= totalPages}
            onClick={() => setPage(page + 1)}
          >
            Siguiente
          </Button>
        </div>
      ) : null}

      {detail}
    </div>
  )
}
