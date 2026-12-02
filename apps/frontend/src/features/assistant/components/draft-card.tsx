import { Button } from '@/components/ui/button'
import { DraftStatusBadge } from '@/features/assistant/components/draft-status-badge'
import { authorRoleLabel, draftSummaries } from '@/features/assistant/lib/draft-summary'
import type { AssistantDraft } from '@/features/assistant/model/types'
import { formatRelativeDateTime } from '@/shared/lib/date-time'

/** Un borrador en la bandeja: fecha, resumen de sus acciones, estado y, en aprobación, el autor. */
export function DraftCard({
  draft,
  showAuthor,
  canDiscard,
  discarding,
  onOpen,
  onDiscard,
}: {
  draft: AssistantDraft
  showAuthor: boolean
  canDiscard: boolean
  discarding?: boolean
  onOpen: () => void
  onDiscard: () => void
}) {
  const summaries = draftSummaries(draft)

  return (
    <div className="rounded-surface border bg-card shadow-card">
      <Button
        type="button"
        variant="ghost"
        className="h-auto min-h-14 w-full items-start justify-between gap-3 whitespace-normal rounded-surface p-3 text-left"
        onClick={onOpen}
      >
        <span className="min-w-0 flex-1 space-y-1">
          <span className="block text-xs text-muted-foreground">
            {formatRelativeDateTime(draft.createdAt)}
            {showAuthor ? ` · ${draft.authorName ?? 'Autor desconocido'} (${authorRoleLabel(draft.authorRole)})` : ''}
          </span>
          {summaries.length > 0 ? (
            summaries.map((summary, index) => (
              <span key={index} className="block text-sm font-medium">
                {summary}
              </span>
            ))
          ) : (
            <span className="block text-sm font-medium">{draft.transcript}</span>
          )}
          {draft.status === 'REJECTED' && draft.rejectReason ? (
            <span className="block text-sm text-muted-foreground">Motivo: {draft.rejectReason}</span>
          ) : null}
        </span>
        <DraftStatusBadge status={draft.status} />
      </Button>
      {canDiscard ? (
        <div className="border-t p-2">
          <Button
            type="button"
            variant="ghost"
            className="h-11 w-full text-destructive hover:text-destructive lg:h-9"
            disabled={discarding}
            onClick={onDiscard}
          >
            {discarding ? 'Descartando…' : 'Descartar'}
          </Button>
        </div>
      ) : null}
    </div>
  )
}
