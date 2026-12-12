import { useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { WorkflowColumnRow } from '@/features/workflow/components/workflow-column-row'
import {
  useReorderWorkflowColumns,
  useUpdateWorkflowColumn,
} from '@/features/workflow/hooks/use-workflow-queries'
import type { WorkflowColumn } from '@/features/workflow/model/types'
import { getErrorMessage } from '@/shared/api/http-client'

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
  const [error, setError] = useState<string | null>(null)
  const ordered = [...columns].sort((a, b) => a.position - b.position)

  async function run(action: () => Promise<unknown>) {
    setError(null)
    try {
      await action()
    } catch (nextError) {
      setError(getErrorMessage(nextError))
    }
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
        if (!next) setError(null)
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
            <WorkflowColumnRow
              key={column.id}
              column={column}
              index={index}
              total={ordered.length}
              busy={busy}
              onUpdate={(id, payload) => updateMutation.mutateAsync({ id, payload })}
              onMove={move}
              onToggleArchive={(target) =>
                void run(() => updateMutation.mutateAsync({ id: target.id, payload: { isArchived: !target.isArchived } }))
              }
              onError={setError}
            />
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
