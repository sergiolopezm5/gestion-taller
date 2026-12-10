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
import { VisitOwnerContext, type VisitOwnerInfo } from '@/features/planning/components/visit-owner-context'
import { VisitsEditor } from '@/features/planning/components/visits-editor'
import { useCreateWorkSlot, useUpdateWorkSlot } from '@/features/planning/hooks/use-planning'
import { useVisitConflicts } from '@/features/planning/hooks/use-visit-conflicts'
import { isVisitDayOnly, newVisit, validateVisits, visitFromSlot, visitStartIso, type VisitDraft } from '@/features/planning/lib/visits'
import type { WorkSlot } from '@/features/planning/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import { useAppAlert } from '@/shared/ui/use-app-alert'
import { useDirtyGuard } from '@/shared/ui/use-dirty-guard'

export type SlotPlannerTarget =
  | {
      mode: 'create'
      workOrderId?: string
      appointmentId?: string
      label?: string
      durationMinutes?: number
      requiresBay?: boolean
      /** Trabajos concretos que cubre la visita (organizador de Hoy). */
      jobIds?: string[]
      /** Contexto que se muestra encima (orden o cita a la que se añade la visita). */
      context?: Pick<VisitOwnerInfo, 'heading' | 'details'>
    }
  | { mode: 'edit'; slot: WorkSlot }

/** Planificar o reprogramar una visita, viendo la agenda del día con sus huecos libres. */
export function SlotPlannerDialog({
  target,
  onOpenChange,
  title,
  onSaved,
}: {
  target: SlotPlannerTarget | null
  onOpenChange: (open: boolean) => void
  title?: string
  /** Tras guardar (al cerrar). */
  onSaved?: () => void
}) {
  const guard = useDirtyGuard({ open: Boolean(target), onOpenChange })
  return (
    <Dialog open={Boolean(target)} onOpenChange={onOpenChange}>
      <DialogContent
        {...guard.dirtyProps}
        onRequestClose={guard.requestClose}
        className="max-h-[92vh] w-[calc(100vw-1.5rem)] max-w-5xl overflow-y-auto p-0"
      >
        {target ? (
          <SlotPlannerForm
            key={target.mode === 'edit' ? target.slot.id : 'new'}
            target={target}
            title={title}
            onDone={(saved) => {
              onOpenChange(false)
              if (saved) onSaved?.()
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function SlotPlannerForm({ target, title, onDone }: { target: SlotPlannerTarget; title?: string; onDone: (saved: boolean) => void }) {
  const { alert, confirm } = useAppAlert()
  const editing = target.mode === 'edit' ? target.slot : null
  const [visits, setVisits] = useState<VisitDraft[]>(() => [
    editing
      ? visitFromSlot(editing)
      : newVisit({
          label: target.mode === 'create' ? (target.label ?? 'Reparación') : 'Reparación',
          durationMinutes: target.mode === 'create' ? (target.durationMinutes ?? 60) : 60,
          requiresBay: target.mode === 'create' ? Boolean(target.requiresBay) : false,
          durationTouched: true,
        }),
  ])
  const [error, setError] = useState<string | null>(null)
  const [attempted, setAttempted] = useState(false)
  const excludeSlotIds = useMemo(() => (editing ? [editing.id] : []), [editing])
  const conflicts = useVisitConflicts(visits, excludeSlotIds, editing?.label ?? 'Esta visita')
  const errors = validateVisits(visits)
  const create = useCreateWorkSlot()
  const update = useUpdateWorkSlot()
  const busy = create.isPending || update.isPending
  const visit = visits[0]

  async function save(options: { unscheduled?: boolean } = {}) {
    setAttempted(true)
    setError(null)
    if (!visit.label.trim()) return setError('Ponle un nombre (p. ej. "Reparación").')
    if (!options.unscheduled && Object.keys(errors).length > 0) return
    if (!options.unscheduled && conflicts.blocking.length > 0) {
      const proceed = await confirm({
        tone: 'warning',
        title: 'La agenda está ocupada a esa hora',
        description: [...new Set(conflicts.blocking.map((item) => item.conflict.message))].join('\n'),
        confirmAction: { label: 'Guardar igualmente' },
      })
      if (!proceed) return
    }
    const dayOnly = !options.unscheduled && isVisitDayOnly(visit)
    const payload = {
      label: visit.label.trim(),
      durationMinutes: Math.max(5, Math.round(visit.durationMinutes)),
      requiresBay: visit.requiresBay,
      // Sin hora: solo el día (nunca `startAt` ni elevador).
      ...(dayOnly ? { scheduledDate: visit.date } : { startAt: options.unscheduled ? null : visitStartIso(visit), bayId: visit.bayId }),
      mechanicId: visit.mechanicId,
    }
    try {
      const result = editing
        ? await update.mutateAsync({ id: editing.id, payload })
        : await create.mutateAsync({
            ...payload,
            workOrderId: target.mode === 'create' ? target.workOrderId : undefined,
            appointmentId: target.mode === 'create' ? target.appointmentId : undefined,
            jobIds: target.mode === 'create' ? target.jobIds : undefined,
          })
      // Los avisos ya se confirmaron antes de guardar; solo se informa de los nuevos (p. ej. otra persona reservó a la vez).
      if (options.unscheduled || conflicts.blocking.length > 0 || !result.warnings?.length) {
        onDone(true)
        return
      }
      await alert({ tone: 'warning', title: 'Guardado con avisos', description: result.warnings.join('\n') })
      onDone(true)
    } catch (nextError) {
      setError(getErrorMessage(nextError))
    }
  }

  const isEditingDated = Boolean(editing?.startAt || editing?.scheduledDate)
  const verb = isEditingDated ? 'Reprogramar' : 'Planificar'
  return (
    <>
      <DialogHeader>
        <DialogTitle className="break-words">{title ?? (editing ? `${verb} «${editing.label}»` : 'Planificar visita')}</DialogTitle>
        <DialogDescription>
          Elige un hueco libre en la agenda del día (o pon día y hora a mano). Si no se sabe aún, déjala sin fecha.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-3 p-4">
        {editing ? (
          <VisitOwnerContext slot={editing} />
        ) : target.mode === 'create' && target.context ? (
          <VisitOwnerContext
            owner={{ workOrderId: target.workOrderId, appointmentId: target.appointmentId, ...target.context }}
          />
        ) : null}
        <VisitsEditor
          visits={visits}
          onChange={setVisits}
          conflicts={conflicts}
          errors={attempted ? errors : {}}
          excludeSlotIds={excludeSlotIds}
          allowAdd={false}
          allowRemove={false}
          allowUnscheduledFirst
          showSummary={false}
          title="Visita"
          description="Arrastrar al calendario también funciona: aquí ves el día con sus huecos libres y lo que ya hay reservado."
        />
        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
      </div>
      <DialogFooter className="flex-wrap gap-2">
        <Button type="button" variant="ghost" onClick={() => onDone(false)} disabled={busy}>
          Cancelar
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={() => void save({ unscheduled: true })}>
          Dejar sin fecha
        </Button>
        <Button type="button" disabled={busy || !visit.date || (!visit.time && !visit.dayOnly)} onClick={() => void save()}>
          {busy ? 'Guardando…' : 'Guardar'}
        </Button>
      </DialogFooter>
    </>
  )
}
