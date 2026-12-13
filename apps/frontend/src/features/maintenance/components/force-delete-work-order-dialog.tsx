import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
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
import { Form, TextFormField } from '@/components/ui/form'
import { forceDeleteWorkOrderRequest } from '@/features/maintenance/api/maintenance-api'
import { forceDeleteFormSchema, type ForceDeleteFormValues } from '@/features/maintenance/model/force-delete-form-schema'
import {
  DANGER_CONFIRMATION_WORD,
  DOCUMENT_STATUS_LABELS,
  DOCUMENT_TYPE_LABELS,
  type WorkOrderDeletionImpact,
} from '@/features/maintenance/model/types'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { formSubmitHandler } from '@/shared/forms/submit'
import { useDirtyGuard } from '@/shared/ui/use-dirty-guard'
import { cn } from '@/lib/utils'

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
  const [error, setError] = useState<string | null>(null)
  const form = useForm<ForceDeleteFormValues>({
    resolver: zodResolver(forceDeleteFormSchema),
    defaultValues: { confirmation: '', documentsChoice: 'delete' },
    mode: 'onTouched',
    shouldFocusError: false,
  })
  const isPending = form.formState.isSubmitting
  const documentsChoice = useWatch({ control: form.control, name: 'documentsChoice' })
  const hasDocuments = impact.documents.length > 0

  const reasons = [
    impact.invoiced ? `está facturada${impact.invoiceNumber ? ` (${impact.invoiceNumber})` : ''}` : null,
    hasDocuments
      ? `tiene ${impact.documents.length} documento${impact.documents.length === 1 ? '' : 's'} de compra vinculado${impact.documents.length === 1 ? '' : 's'}`
      : null,
  ].filter(Boolean)

  const submit = formSubmitHandler(form, async (values) => {
    setError(null)
    try {
      await forceDeleteWorkOrderRequest(impact.id, hasDocuments && values.documentsChoice === 'delete')
      await onDeleted()
    } catch (nextError) {
      // El servidor no tiene campos aquí: todo va al aviso del diálogo, con su mensaje en español.
      setError(applyServerErrors(form, nextError, () => null) ?? null)
      void focusFirstError(document.getElementById('force-delete-work-order-form'))
    }
  })

  return (
    <Form {...form}>
      <form id="force-delete-work-order-form" noValidate onSubmit={submit}>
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
                  onSelect={() => form.setValue('documentsChoice', 'delete')}
                  title="Borrar también estos documentos"
                  text="Se deshace el stock que movieron y se ajustan los pedidos y solicitudes que dependían de ellos."
                />
                <ChoiceButton
                  selected={documentsChoice === 'keep'}
                  onSelect={() => form.setValue('documentsChoice', 'keep')}
                  title="Conservar los documentos"
                  text="Siguen en Compras, pero sin vínculo con ninguna orden."
                />
              </div>
            </section>
          ) : null}

          <TextFormField
            name="confirmation"
            label={`Escribe ${DANGER_CONFIRMATION_WORD} para confirmar`}
            placeholder={DANGER_CONFIRMATION_WORD}
            autoComplete="off"
            className="space-y-1.5"
          />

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
          <Button type="submit" variant="destructive" disabled={isPending}>
            {isPending ? 'Eliminando…' : 'Eliminar definitivamente'}
          </Button>
        </DialogFooter>
      </form>
    </Form>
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
