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
import { VisitsEditor } from '@/features/planning/components/visits-editor'
import { useSyncWorkOrderSlots, useWorkOrderSlots } from '@/features/planning/hooks/use-planning'
import { useVisitConflicts } from '@/features/planning/hooks/use-visit-conflicts'
import { sortVisits, visitFromSlot, visitToSyncItem } from '@/features/planning/lib/visits'
import {
  mapVisitsServerPath,
  visitEditorErrors,
  visitsFormSchema,
  type VisitsFormValues,
} from '@/features/planning/model/visits-form-schema'
import type { WorkSlot } from '@/features/planning/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { applyServerErrors } from '@/shared/forms/server-errors'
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
  return (
    <Dialog open={Boolean(workOrderId)} onOpenChange={onOpenChange}>
      {workOrderId ? (
        <VisitsLoader
          workOrderId={workOrderId}
          title={title}
          focusSlotId={focusSlotId}
          onOpenChange={onOpenChange}
        />
      ) : null}
    </Dialog>
  )
}

const CONTENT_CLASS = 'max-h-[92vh] w-[calc(100vw-1.5rem)] max-w-5xl overflow-y-auto p-0'

function VisitsLoader({
  workOrderId,
  title,
  focusSlotId,
  onOpenChange,
}: {
  workOrderId: string
  title?: string
  focusSlotId?: string | null
  onOpenChange: (open: boolean) => void
}) {
  const slotsQuery = useWorkOrderSlots(workOrderId)
  if (!slotsQuery.data) {
    return (
      <DialogContent className={CONTENT_CLASS}>
        <div className="p-6">
          {slotsQuery.error ? <p className="text-sm text-destructive">{getErrorMessage(slotsQuery.error)}</p> : <LoadingState label="Cargando visitas…" />}
        </div>
      </DialogContent>
    )
  }
  return <VisitsForm workOrderId={workOrderId} slots={slotsQuery.data} title={title} focusSlotId={focusSlotId} onOpenChange={onOpenChange} />
}

const VISITS_FORM_ID = 'work-order-visits-form'
const visitsSchema = visitsFormSchema()

function VisitsForm({
  workOrderId,
  slots,
  title,
  focusSlotId,
  onOpenChange,
}: {
  workOrderId: string
  slots: WorkSlot[]
  title?: string
  focusSlotId?: string | null
  onOpenChange: (open: boolean) => void
}) {
  const onDone = () => onOpenChange(false)
  const { confirm, alert } = useAppAlert()
  const form = useForm<VisitsFormValues>({
    resolver: zodResolver(visitsSchema),
    defaultValues: { visits: sortVisits(slots.filter((slot) => slot.status !== 'CANCELLED')).map(visitFromSlot) },
    mode: 'onTouched',
    shouldFocusError: false,
  })
  const [error, setError] = useState<string>()
  // «Sucio» = el formulario ha cambiado respecto a sus valores iniciales.
  const guard = useDirtyGuard({ open: true, onOpenChange, isDirty: form.formState.isDirty })
  const visits = useWatch({ control: form.control, name: 'visits' })
  const excludeSlotIds = useMemo(() => slots.map((slot) => slot.id), [slots])
  const conflicts = useVisitConflicts(visits, excludeSlotIds, 'Visita')
  const { errors, labelErrors } = visitEditorErrors(visits, form.formState.errors)
  const sync = useSyncWorkOrderSlots()

  async function persist(values: VisitsFormValues) {
    setError(undefined)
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
      const result = await sync.mutateAsync({ workOrderId, slots: values.visits.map((visit) => visitToSyncItem(visit, 'Trabajo')) })
      if (conflicts.blocking.length === 0 && result.warnings.length > 0) {
        await alert({ tone: 'warning', title: 'Guardado con avisos', description: result.warnings.join('\n') })
      }
      onDone()
    } catch (nextError) {
      // `slots.i.*` del servidor es `visits.i` en el formulario (mismo orden que se envió).
      setError(applyServerErrors(form, nextError, (path) => mapVisitsServerPath(path)))
      void focusFirstError(document.getElementById(VISITS_FORM_ID))
    }
  }

  const save = form.handleSubmit(persist, () => void focusFirstError(document.getElementById(VISITS_FORM_ID)))

  return (
    <DialogContent onRequestClose={guard.requestClose} className={CONTENT_CLASS}>
      <DialogHeader>
        <DialogTitle>{title ?? 'Visitas de la orden'}</DialogTitle>
        <DialogDescription>Mueve, añade o quita visitas. Las que ya están en curso o hechas no se pueden reprogramar.</DialogDescription>
      </DialogHeader>
      <Form {...form}>
      <div id={VISITS_FORM_ID} className="space-y-3 p-4">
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
          allowRemoveAll
          allowUnscheduledFirst
          showSummary={false}
          title="Visitas"
          firstLabelPlaceholder="Reparación"
          initialActiveKey={focusSlotId}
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
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={() => void guard.requestClose()} disabled={sync.isPending}>
          Cancelar
        </Button>
        <Button type="button" onClick={() => void save()} disabled={sync.isPending}>
          {sync.isPending ? 'Guardando…' : 'Guardar visitas'}
        </Button>
      </DialogFooter>
    </DialogContent>
  )
}
