import { Plus, Trash2 } from 'lucide-react'
import type { FieldErrors } from 'react-hook-form'
import type {
  PurchaseRequestFormValues,
  PurchaseRequestLineValues,
} from '@/features/purchaseRequests/model/purchase-request-form-schema'

/** Primer mensaje de error de una línea (de zod o del servidor), para pintarlo en su tarjeta. */
function firstLineError(errors: FieldErrors<PurchaseRequestFormValues>['lines'], index: number) {
  const row = errors?.[index]
  if (!row) return undefined
  const entries = Object.values(row) as Array<{ message?: string } | undefined>
  return entries.find((entry) => entry?.message)?.message
}

/**
 * Lista de líneas de la solicitud en móvil: cada tarjeta abre el panel de edición. Una línea con
 * error se marca (`aria-invalid`, para el foco al guardar) y dice qué falla.
 */
export function PurchaseRequestLinesMobile({
  lines,
  errors,
  onAdd,
  onEdit,
  onDelete,
}: {
  lines: PurchaseRequestLineValues[]
  errors: FieldErrors<PurchaseRequestFormValues>['lines']
  onAdd: () => void
  onEdit: (index: number) => void
  onDelete: (index: number) => void
}) {
  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <div className="divide-y">
        {lines.map((line, index) => {
          const reference = line.estimatedReference.trim() || 'Sin referencia'
          const description = line.description.trim() || 'Sin descripción'
          const notes = line.notes.trim()
          const error = firstLineError(errors, index)

          return (
            <div key={line.lineId || `mobile-line-${index}`} className="flex min-w-0 items-stretch">
              <button
                type="button"
                className="min-w-0 flex-1 px-3 py-3 text-left active:bg-muted/60"
                aria-invalid={error ? true : undefined}
                onClick={() => onEdit(index)}
              >
                <div className="flex min-w-0 items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      {reference}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-sm font-medium text-foreground">{description}</p>
                  </div>
                  <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                    x {line.quantity || '—'}
                  </span>
                </div>
                {notes ? <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{notes}</p> : null}
                {error ? <p className="mt-1 text-xs text-destructive">{error}</p> : null}
              </button>
              {lines.length > 1 ? (
                <button
                  type="button"
                  className="grid w-11 shrink-0 place-items-center border-l text-muted-foreground active:bg-destructive/10 active:text-destructive"
                  aria-label="Eliminar material"
                  onClick={() => onDelete(index)}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              ) : null}
            </div>
          )
        })}
      </div>

      <button
        type="button"
        className="flex min-h-11 w-full items-center justify-center gap-2 border-t px-3 py-3 text-sm font-medium text-primary active:bg-primary/5"
        onClick={onAdd}
      >
        <Plus className="h-4 w-4" />
        Añadir material
      </button>
    </div>
  )
}
