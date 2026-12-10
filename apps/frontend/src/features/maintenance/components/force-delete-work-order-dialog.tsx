import { useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { forceDeleteWorkOrderRequest } from '@/features/maintenance/api/maintenance-api'
import {
  DANGER_CONFIRMATION_WORD,
  DOCUMENT_STATUS_LABELS,
  DOCUMENT_TYPE_LABELS,
  type WorkOrderDeletionImpact,
} from '@/features/maintenance/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import { useDirtyGuard } from '@/shared/ui/use-dirty-guard'
import { cn } from '@/lib/utils'

type DocumentsChoice = 'delete' | 'keep'

/**
 * Borrado forzado de una OT protegida (facturada o con documentos de compra).
 * Solo superadministrador: pide escribir la palabra de confirmación.
 */
export function ForceDeleteWorkOrderDialog({
  impact,
  onOpenChange,
  onDeleted,
}: {
  impact: WorkOrderDeletionImpact | null
  onOpenChange: (open: boolean) => void
  onDeleted: () => Promise<void> | void
}) {
  const guard = useDirtyGuard({ open: Boolean(impact), onOpenChange })
  return (
    <Dialog open={Boolean(impact)} onOpenChange={onOpenChange}>
      <DialogContent {...guard.dirtyProps} onRequestClose={guard.requestClose} className="max-w-lg p-0">
        {impact ? (
          // Se monta de nuevo con cada orden: el formulario empieza limpio.
          <ForceDeleteForm
            key={impact.id}
            impact={impact}
            onCancel={() => void guard.requestClose()}
            onDeleted={onDeleted}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function ForceDeleteForm({
  impact,
  onCancel,
  onDeleted,
}: {
  impact: WorkOrderDeletionImpact
  onCancel: () => void
  onDeleted: () => Promise<void> | void
}) {
  const [documentsChoice, setDocumentsChoice] = useState<DocumentsChoice>('delete')
  const [typed, setTyped] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isPending, setIsPending] = useState(false)
  const confirmed = typed.trim().toUpperCase() === DANGER_CONFIRMATION_WORD
  const hasDocuments = impact.documents.length > 0

  const reasons = [
    impact.invoiced ? `está facturada${impact.invoiceNumber ? ` (${impact.invoiceNumber})` : ''}` : null,
    hasDocuments
      ? `tiene ${impact.documents.length} documento${impact.documents.length === 1 ? '' : 's'} de compra vinculado${impact.documents.length === 1 ? '' : 's'}`
      : null,
  ].filter(Boolean)

  async function submit() {
    if (!confirmed || isPending) return
    setIsPending(true)
    setError(null)
    try {
      await forceDeleteWorkOrderRequest(impact.id, hasDocuments && documentsChoice === 'delete')
      await onDeleted()
    } catch (nextError) {
      setError(getErrorMessage(nextError))
    } finally {
      setIsPending(false)
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <DialogHeader className="pr-14">
        <DialogTitle>Forzar la eliminación de la orden #{impact.internalNumber}</DialogTitle>
        <DialogDescription>Solo superadministrador. No se puede deshacer.</DialogDescription>
      </DialogHeader>

      <div className="space-y-4 p-4">
        <div className="flex gap-3 rounded-control border border-destructive/40 bg-destructive/5 p-3 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden />
          <p>
            Esta orden está protegida porque {reasons.join(' y ')}. Se borrará con sus servicios, tiempos
            {impact.timeEntries > 0 ? ` (${impact.timeEntries} fichajes)` : ''}, materiales, inspecciones y visitas
            de la agenda.
            {impact.consumedParts > 0
              ? ` Los ${impact.consumedParts} materiales que consumió vuelven al stock.`
              : ''}
          </p>
        </div>

        {hasDocuments ? (
          <section className="space-y-2">
            <h3 className="text-sm font-medium">Documentos de compra vinculados</h3>
            <ul className="divide-y rounded-control border text-sm">
              {impact.documents.map((document) => (
                <li key={`${document.type}:${document.id}`} className="flex items-center justify-between gap-3 px-3 py-2">
                  <span>
                    <span className="text-muted-foreground">{DOCUMENT_TYPE_LABELS[document.type]} · </span>
                    <span className="font-medium">{document.internalNumber}</span>
                  </span>
                  {document.status ? (
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {DOCUMENT_STATUS_LABELS[document.status] ?? document.status}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
            <div className="space-y-2" role="radiogroup" aria-label="Qué hacer con los documentos">
              <ChoiceButton
                selected={documentsChoice === 'delete'}
                onSelect={() => setDocumentsChoice('delete')}
                title="Borrar también estos documentos"
                text="Se deshace el stock que movieron y se ajustan los pedidos y solicitudes que dependían de ellos."
              />
              <ChoiceButton
                selected={documentsChoice === 'keep'}
                onSelect={() => setDocumentsChoice('keep')}
                title="Conservar los documentos"
                text="Siguen en Compras, pero sin vínculo con ninguna orden."
              />
            </div>
          </section>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="force-delete-work-order-confirmation">
            Escribe {DANGER_CONFIRMATION_WORD} para confirmar
          </Label>
          <Input
            id="force-delete-work-order-confirmation"
            value={typed}
            placeholder={DANGER_CONFIRMATION_WORD}
            autoComplete="off"
            onChange={(event) => setTyped(event.target.value)}
          />
        </div>

        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
      </div>

      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" variant="destructive" disabled={!confirmed || isPending}>
          {isPending ? 'Eliminando…' : 'Eliminar definitivamente'}
        </Button>
      </DialogFooter>
    </form>
  )
}

function ChoiceButton({
  selected,
  onSelect,
  title,
  text,
}: {
  selected: boolean
  onSelect: () => void
  title: string
  text: string
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        'w-full rounded-control border p-3 text-left transition-colors',
        selected ? 'border-destructive ring-1 ring-destructive/40' : 'hover:bg-muted',
      )}
    >
      <span className="block text-sm font-medium">{title}</span>
      <span className="block text-xs text-muted-foreground">{text}</span>
    </button>
  )
}
