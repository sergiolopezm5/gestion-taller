import { useMemo, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Form } from '@/components/ui/form'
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
import { isVisitDayOnly, newVisit, visitFromSlot, visitStartIso } from '@/features/planning/lib/visits'
import {
  mapVisitsServerPath,
  visitEditorErrors,
  visitsFormSchema,
  type VisitsFormValues,
} from '@/features/planning/model/visits-form-schema'
import type { WorkSlot } from '@/features/planning/model/types'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { applyServerErrors } from '@/shared/forms/server-errors'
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
  return (
    <Dialog open={Boolean(target)} onOpenChange={onOpenChange}>
      {target ? (
        <SlotPlannerForm
          key={target.mode === 'edit' ? target.slot.id : 'new'}
          target={target}
          title={title}
          onOpenChange={onOpenChange}
          onDone={(saved) => {
            onOpenChange(false)
            if (saved) onSaved?.()
          }}
        />
      ) : null}
    </Dialog>
  )
}

const SLOT_FORM_ID = 'slot-planner-form'
const slotPlannerSchema = visitsFormSchema({ requireLabel: true })

function SlotPlannerForm({
  target,
  title,
  onOpenChange,
  onDone,
}: {
  target: SlotPlannerTarget
  title?: string
  onOpenChange: (open: boolean) => void
  onDone: (saved: boolean) => void
}) {
  const { alert, confirm } = useAppAlert()
  const editing = target.mode === 'edit' ? target.slot : null
  const form = useForm<VisitsFormValues>({
    resolver: zodResolver(slotPlannerSchema),
    defaultValues: {
      visits: [
        editing
          ? visitFromSlot(editing)
          : newVisit({
              label: target.mode === 'create' ? (target.label ?? 'Reparación') : 'Reparación',
              durationMinutes: target.mode === 'create' ? (target.durationMinutes ?? 60) : 60,
              requiresBay: target.mode === 'create' ? Boolean(target.requiresBay) : false,
              durationTouched: true,
            }),
      ],
    },
    mode: 'onTouched',
    shouldFocusError: false,
  })
  const [error, setError] = useState<string>()
  // «Sucio» = el formulario ha cambiado respecto a sus valores iniciales (también al elegir un hueco en la agenda).
  const guard = useDirtyGuard({ open: true, onOpenChange, isDirty: form.formState.isDirty })
  const visits = useWatch({ control: form.control, name: 'visits' })
  const excludeSlotIds = useMemo(() => (editing ? [editing.id] : []), [editing])
  const conflicts = useVisitConflicts(visits, excludeSlotIds, editing?.label ?? 'Esta visita')
  const { errors, labelErrors } = visitEditorErrors(visits, form.formState.errors)
  const create = useCreateWorkSlot()
  const update = useUpdateWorkSlot()
  const busy = create.isPending || update.isPending
  const visit = visits[0]

  async function persist(values: VisitsFormValues, options: { unscheduled?: boolean }) {
    setError(undefined)
    const [visit] = values.visits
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
      setError(applyServerErrors(form, nextError, (path) => mapVisitsServerPath(path, { single: true })))
      void focusFirstError(document.getElementById(SLOT_FORM_ID))
    }
  }

  function save(options: { unscheduled?: boolean } = {}) {
    // «Dejar sin fecha» ignora la hora suelta: no debe bloquearse por «Falta la fecha».
    if (options.unscheduled && visit.time && !visit.date) form.setValue('visits.0.time', '')
    return form.handleSubmit(
      (values) => persist(values, options),
      () => void focusFirstError(document.getElementById(SLOT_FORM_ID)),
    )()
  }

  const isEditingDated = Boolean(editing?.startAt || editing?.scheduledDate)
  const verb = isEditingDated ? 'Reprogramar' : 'Planificar'
  return (
    <DialogContent
      onRequestClose={guard.requestClose}
      className="max-h-[92vh] w-[calc(100vw-1.5rem)] max-w-5xl overflow-y-auto p-0"
    >
      <DialogHeader>
        <DialogTitle className="break-words">{title ?? (editing ? `${verb} «${editing.label}»` : 'Planificar visita')}</DialogTitle>
        <DialogDescription>
          Elige un hueco libre en la agenda del día o pon día y hora a mano; sin hora queda para ese día. Si no se sabe aún, déjala sin fecha.
        </DialogDescription>
      </DialogHeader>
      <Form {...form}>
      <div id={SLOT_FORM_ID} className="space-y-3 p-4">
        {editing ? (
          <VisitOwnerContext slot={editing} />
        ) : target.mode === 'create' && target.context ? (
          <VisitOwnerContext
            owner={{ workOrderId: target.workOrderId, appointmentId: target.appointmentId, ...target.context }}
          />
        ) : null}
        <Controller
          control={form.control}
          name="visits"
          render={({ field }) => (
        <VisitsEditor
          visits={field.value}
          onChange={field.onChange}
          conflicts={conflicts}
          errors={errors}
          labelErrors={labelErrors}
          onRowBlur={(index) => void form.trigger([`visits.${index}`, `visits.${index}.label`])}
          excludeSlotIds={excludeSlotIds}
          allowAdd={false}
          allowRemove={false}
          allowUnscheduledFirst
          showSummary={false}
          title="Visita"
          description="Arrastrar al calendario también funciona: aquí ves el día con sus huecos libres y lo que ya hay reservado."
        />
          )}
        />
        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
      </div>
      </Form>
      <DialogFooter className="flex-wrap gap-2">
        <Button type="button" variant="ghost" onClick={() => void guard.requestClose()} disabled={busy}>
          Cancelar
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={() => void save({ unscheduled: true })}>
          Dejar sin fecha
        </Button>
        <Button type="button" disabled={busy || !visit.date} onClick={() => void save()}>
          {busy ? 'Guardando…' : 'Guardar'}
        </Button>
      </DialogFooter>
    </DialogContent>
  )
}
