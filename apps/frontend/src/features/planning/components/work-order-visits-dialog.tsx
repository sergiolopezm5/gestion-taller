import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { VisitsEditor } from '@/features/planning/components/visits-editor'
import { useSyncWorkOrderSlots, useWorkOrderSlots } from '@/features/planning/hooks/use-planning'
import { useVisitConflicts } from '@/features/planning/hooks/use-visit-conflicts'
import { sortVisits, validateVisits, visitFromSlot, visitToSyncItem, type VisitDraft } from '@/features/planning/lib/visits'
import type { WorkSlot } from '@/features/planning/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import { LoadingState } from '@/shared/ui/states'
import { useAppAlert } from '@/shared/ui/use-app-alert'
import { useDirtyGuard } from '@/shared/ui/use-dirty-guard'

/** "Editar visitas" de una OT: mover, añadir, dejar sin fecha o quitar sus visitas de una vez. */
export function WorkOrderVisitsDialog({
  workOrderId,
  title,
  focusSlotId,
  onOpenChange,
}: {
  workOrderId: string | null
  title?: string
  /** Visita desde la que se abrió: queda activa y visible. */
  focusSlotId?: string | null
  onOpenChange: (open: boolean) => void
}) {
  const guard = useDirtyGuard({ open: Boolean(workOrderId), onOpenChange })
  return (
    <Dialog open={Boolean(workOrderId)} onOpenChange={onOpenChange}>
      <DialogContent
        {...guard.dirtyProps}
        onRequestClose={guard.requestClose}
        className="max-h-[92vh] w-[calc(100vw-1.5rem)] max-w-5xl overflow-y-auto p-0"
      >
        {workOrderId ? (
          <VisitsLoader workOrderId={workOrderId} title={title} focusSlotId={focusSlotId} onDone={() => onOpenChange(false)} />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function VisitsLoader({
  workOrderId,
  title,
  focusSlotId,
  onDone,
}: {
  workOrderId: string
  title?: string
  focusSlotId?: string | null
  onDone: () => void
}) {
  const slotsQuery = useWorkOrderSlots(workOrderId)
  if (!slotsQuery.data) {
    return (
      <div className="p-6">
        {slotsQuery.error ? <p className="text-sm text-destructive">{getErrorMessage(slotsQuery.error)}</p> : <LoadingState label="Cargando visitas…" />}
      </div>
    )
  }
  return <VisitsForm workOrderId={workOrderId} slots={slotsQuery.data} title={title} focusSlotId={focusSlotId} onDone={onDone} />
}

function VisitsForm({
  workOrderId,
  slots,
  title,
  focusSlotId,
  onDone,
}: {
  workOrderId: string
  slots: WorkSlot[]
  title?: string
  focusSlotId?: string | null
  onDone: () => void
}) {
  const { confirm, alert } = useAppAlert()
  const [visits, setVisits] = useState<VisitDraft[]>(() =>
    sortVisits(slots.filter((slot) => slot.status !== 'CANCELLED')).map(visitFromSlot),
  )
  const [attempted, setAttempted] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const excludeSlotIds = useMemo(() => slots.map((slot) => slot.id), [slots])
  const conflicts = useVisitConflicts(visits, excludeSlotIds, 'Visita')
  const errors = validateVisits(visits)
  const sync = useSyncWorkOrderSlots()

  async function save() {
    setAttempted(true)
    setError(null)
    if (Object.keys(errors).length > 0) return
    if (conflicts.blocking.length > 0) {
      const proceed = await confirm({
        tone: 'warning',
        title: 'La agenda está ocupada a esa hora',
        description: [...new Set(conflicts.blocking.map((item) => item.conflict.message))].join('\n'),
        confirmAction: { label: 'Guardar igualmente' },
      })
      if (!proceed) return
    }
    try {
      const result = await sync.mutateAsync({ workOrderId, slots: visits.map((visit) => visitToSyncItem(visit, 'Trabajo')) })
      if (conflicts.blocking.length === 0 && result.warnings.length > 0) {
        await alert({ tone: 'warning', title: 'Guardado con avisos', description: result.warnings.join('\n') })
      }
      onDone()
    } catch (nextError) {
      setError(getErrorMessage(nextError))
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{title ?? 'Visitas de la orden'}</DialogTitle>
        <DialogDescription>Mueve, añade o quita visitas. Las que ya están en curso o hechas no se pueden reprogramar.</DialogDescription>
      </DialogHeader>
      <div className="space-y-3 p-4">
        <VisitsEditor
          visits={visits}
          onChange={setVisits}
          conflicts={conflicts}
          errors={attempted ? errors : {}}
          excludeSlotIds={excludeSlotIds}
          allowRemoveAll
          allowUnscheduledFirst
          showSummary={false}
          title="Visitas"
          firstLabelPlaceholder="Reparación"
          initialActiveKey={focusSlotId}
        />
        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
      </div>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone} disabled={sync.isPending}>
          Cancelar
        </Button>
        <Button type="button" onClick={() => void save()} disabled={sync.isPending}>
          {sync.isPending ? 'Guardando…' : 'Guardar visitas'}
        </Button>
      </DialogFooter>
    </>
  )
}
