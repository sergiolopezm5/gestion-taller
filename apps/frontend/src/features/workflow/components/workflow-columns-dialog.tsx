import { useState } from 'react'
import { ArrowDown, ArrowUp, Eye, EyeOff } from 'lucide-react'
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
import { DurationInput } from '@/shared/ui/duration-input'
import { isFinalStatus } from '@/shared/lib/status-alert'
import {
  useReorderWorkflowColumns,
  useUpdateWorkflowColumn,
} from '@/features/workflow/hooks/use-workflow-queries'
import type { WorkflowColumn } from '@/features/workflow/model/types'
import {
  TONE_CLASSES,
  WORK_ORDER_STATUS_LABELS,
  WORK_ORDER_STATUS_TONES,
} from '@/features/workOrders/model/status'
import { getErrorMessage } from '@/shared/api/http-client'
import { cn } from '@/lib/utils'

/**
 * Cada columna corresponde a un estado de la OT. Aquí solo se cambia el
 * nombre visible, el orden, si se muestra en el tablero y el aviso por tiempo
 * en el estado (solo estados no finales).
 */
export function WorkflowColumnsDialog({
  open,
  onOpenChange,
  columns,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  columns: WorkflowColumn[]
}) {
  const updateMutation = useUpdateWorkflowColumn()
  const reorderMutation = useReorderWorkflowColumns()
  // Borradores de nombre: solo mientras se edita un campo.
  const [names, setNames] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  // Cambia tras un error para que el campo de aviso vuelva al valor guardado.
  const [resetKey, setResetKey] = useState(0)
  const ordered = [...columns].sort((a, b) => a.position - b.position)

  async function run(action: () => Promise<unknown>) {
    setError(null)
    try {
      await action()
    } catch (nextError) {
      setError(getErrorMessage(nextError))
      setResetKey((current) => current + 1)
    }
  }

  function saveName(column: WorkflowColumn) {
    const name = names[column.id]?.trim()
    setNames((current) => {
      const next = { ...current }
      delete next[column.id]
      return next
    })
    if (!name || name === column.name) return
    void run(() => updateMutation.mutateAsync({ id: column.id, payload: { name } }))
  }

  function saveAlert(column: WorkflowColumn, minutes: number | null) {
    if (minutes === null || minutes === (column.alertAfterMinutes ?? null)) return
    void run(() => updateMutation.mutateAsync({ id: column.id, payload: { alertAfterMinutes: minutes } }))
  }

  function clearAlert(column: WorkflowColumn) {
    void run(() => updateMutation.mutateAsync({ id: column.id, payload: { alertAfterMinutes: null } }))
  }

  function move(index: number, delta: -1 | 1) {
    const target = index + delta
    if (target < 0 || target >= ordered.length) return
    const ids = ordered.map((column) => column.id)
    ;[ids[index], ids[target]] = [ids[target], ids[index]]
    void run(() => reorderMutation.mutateAsync(ids))
  }

  const busy = updateMutation.isPending || reorderMutation.isPending

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setNames({})
          setError(null)
        }
        onOpenChange(next)
      }}
    >
      <DialogContent className="max-w-xl p-0">
        <DialogHeader>
          <DialogTitle>Columnas del tablero</DialogTitle>
          <DialogDescription>
            Cada columna es un estado de la orden. Puedes cambiar su nombre, su orden y ocultar las que no uses. También puedes avisar cuando una orden lleve demasiado tiempo en un estado.
          </DialogDescription>
        </DialogHeader>
        <ul className="divide-y px-4 py-2">
          {ordered.map((column, index) => (
            <li key={column.id} className={cn('space-y-2 py-2', column.isArchived && 'opacity-60')}>
              <div className="flex items-center gap-2">
              <span
                className={cn('h-2.5 w-2.5 shrink-0 rounded-full', TONE_CLASSES[WORK_ORDER_STATUS_TONES[column.mappedStatus]].dot)}
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1 space-y-0.5">
                <Input
                  aria-label={`Nombre de la columna ${WORK_ORDER_STATUS_LABELS[column.mappedStatus]}`}
                  value={names[column.id] ?? column.name}
                  maxLength={80}
                  onChange={(event) => setNames((current) => ({ ...current, [column.id]: event.target.value }))}
                  onBlur={() => saveName(column)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') event.currentTarget.blur()
                  }}
                />
                <p className="text-[11px] text-muted-foreground">
                  Estado: {WORK_ORDER_STATUS_LABELS[column.mappedStatus]}
                  {column.count ? ` · ${column.count} órdenes` : ''}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={busy || index === 0}
                onClick={() => move(index, -1)}
                aria-label="Subir"
              >
                <ArrowUp className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={busy || index === ordered.length - 1}
                onClick={() => move(index, 1)}
                aria-label="Bajar"
              >
                <ArrowDown className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={busy}
                onClick={() =>
                  void run(() => updateMutation.mutateAsync({ id: column.id, payload: { isArchived: !column.isArchived } }))
                }
                aria-label={column.isArchived ? 'Mostrar columna' : 'Ocultar columna'}
                title={column.isArchived ? 'Mostrar en el tablero' : 'Ocultar del tablero'}
              >
                {column.isArchived ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </Button>
              </div>
              {isFinalStatus(column.mappedStatus) ? null : (
                <div className="flex flex-wrap items-center gap-2 pl-[1.125rem]">
                  <span className="text-xs text-muted-foreground">Avisar tras</span>
                  <DurationInput
                    key={`${column.id}-${resetKey}`}
                    variant="inline"
                    dense
                    label={`Avisar tras · ${column.name}`}
                    value={column.alertAfterMinutes ?? null}
                    disabled={busy}
                    onCommit={(minutes) => saveAlert(column, minutes)}
                  />
                  {column.alertAfterMinutes ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={() => clearAlert(column)}
                    >
                      Quitar aviso
                    </Button>
                  ) : null}
                </div>
              )}
            </li>
          ))}
        </ul>
        <p className="px-4 text-xs text-muted-foreground">
          «Avisar tras» marca las órdenes que superan ese tiempo en el estado. Mínimo 5 minutos; los estados finales no tienen aviso.
        </p>
        {error ? <p className="px-4 text-sm text-destructive" role="alert">{error}</p> : null}
        <DialogFooter>
          <Button type="button" onClick={() => onOpenChange(false)}>
            Hecho
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
