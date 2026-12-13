import { useMemo, useState } from 'react'
import { CalendarClock, Pin, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/features/auth/model/auth-store'
import { canWriteSchedule } from '@/features/auth/lib/permissions'
import { SlotPlannerDialog, type SlotPlannerTarget } from '@/features/planning/components/slot-planner-dialog'
import type { VisitOwnerInfo } from '@/features/planning/components/visit-owner-context'
import { useDeleteWorkSlot, useWorkOrderSlots } from '@/features/planning/hooks/use-planning'
import { WAITING_REASON_LABELS, WORK_SLOT_STATUS_LABELS } from '@/features/planning/model/labels'
import type { WorkSlot } from '@/features/planning/model/types'
import { formatVisitWhen, sortVisits } from '@/features/planning/lib/visits'
import { WorkOrderTabToolbar } from '@/features/workOrders/components/work-order-tab-toolbar'
import { getErrorMessage } from '@/shared/api/http-client'
import { formatDurationShort, isDayOnly } from '@/shared/lib/date-time'
import { EmptyState, ErrorState, LoadingState } from '@/shared/ui/states'
import { useAppAlert } from '@/shared/ui/use-app-alert'
import { cn } from '@/lib/utils'

const STATUS_DOT: Record<WorkSlot['status'], string> = {
  UNSCHEDULED: 'bg-warning',
  PLANNED: 'bg-primary',
  IN_PROGRESS: 'bg-info',
  DONE: 'bg-success',
  CANCELLED: 'bg-muted-foreground',
}

const STATUS_CHIP: Partial<Record<WorkSlot['status'], string>> = {
  IN_PROGRESS: 'border-info/30 bg-info/10 text-info',
  DONE: 'border-success/30 bg-success/10 text-success',
}

/**
 * Visitas de trabajo de la OT: cuándo, con quién y cuánto. Una OT puede tener
 * varias (diagnosis hoy, reparación otro día…). Mismo patrón que el resto de
 * pestañas: barra con buscador y "+ Añadir visita", y una tarjeta por visita.
 */
export function WorkOrderPlanningTab({
  workOrderId,
  readOnly,
  remainingMinutes,
  context,
}: {
  workOrderId: string
  readOnly?: boolean
  remainingMinutes: number
  /** Orden, vehículo y cliente, para el formulario de añadir visita. */
  context?: Pick<VisitOwnerInfo, 'heading' | 'details'>
}) {
  const { user } = useAuth()
  const canPlan = canWriteSchedule(user?.role) && !readOnly
  const slotsQuery = useWorkOrderSlots(workOrderId)
  const removeSlot = useDeleteWorkSlot()
  const { alert, confirm } = useAppAlert()
  const [target, setTarget] = useState<SlotPlannerTarget | null>(null)
  const [search, setSearch] = useState('')

  const visits = useMemo(
    () => sortVisits((slotsQuery.data ?? []).filter((slot) => slot.status !== 'CANCELLED')),
    [slotsQuery.data],
  )
  const query = search.trim().toLowerCase()
  const shown = query
    ? visits.filter((slot) =>
        [slot.label, slot.mechanic?.name, slot.bay?.name].some((value) => value?.toLowerCase().includes(query)),
      )
    : visits
  const pendingMinutes = visits
    .filter((slot) => slot.status === 'PLANNED' || slot.status === 'UNSCHEDULED')
    .reduce((sum, slot) => sum + slot.durationMinutes, 0)

  async function run(action: () => Promise<unknown>) {
    try {
      await action()
    } catch (error) {
      await alert({ tone: 'danger', title: 'No se pudo completar', description: getErrorMessage(error) })
    }
  }

  function addVisit() {
    const leftover = remainingMinutes - pendingMinutes
    setTarget({
      mode: 'create',
      workOrderId,
      label: visits.length === 0 ? 'Reparación' : `Visita ${visits.length + 1}`,
      durationMinutes: leftover > 0 ? Math.max(30, leftover) : 60,
      context,
    })
  }

  async function remove(slot: WorkSlot) {
    const accepted = await confirm({
      tone: 'danger',
      title: 'Quitar visita',
      description: `Se elimina "${slot.label}" de la agenda.`,
      confirmAction: { label: 'Quitar', variant: 'destructive' },
    })
    if (accepted) await run(() => removeSlot.mutateAsync(slot.id))
  }

  return (
    <section className="space-y-4">
      <WorkOrderTabToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Buscar visitas..."
        onAction={canPlan ? addVisit : undefined}
        actionLabel="Añadir visita"
      />

      {slotsQuery.isLoading ? <LoadingState label="Cargando visitas..." /> : null}
      {slotsQuery.error ? <ErrorState message={getErrorMessage(slotsQuery.error)} /> : null}

      {slotsQuery.data ? (
        <p className="px-1 text-xs text-muted-foreground">
          Pendiente según presupuesto: {formatDurationShort(remainingMinutes)} · Planificado: {formatDurationShort(pendingMinutes)}
        </p>
      ) : null}

      {slotsQuery.data && shown.length === 0 ? (
        <EmptyState
          title={query ? 'Sin resultados' : 'Sin visitas todavía'}
          subtitle={
            query
              ? 'Prueba con otro nombre o mecánico.'
              : 'Añade una visita para decidir cuándo se hace el trabajo y que cuente en la carga del taller.'
          }
        />
      ) : null}

      {shown.length > 0 ? (
        <ol className="space-y-3">
          {shown.map((slot) => {
            const position = visits.findIndex((visit) => visit.id === slot.id) + 1
            const editable = canPlan && (slot.status === 'PLANNED' || slot.status === 'UNSCHEDULED')
            const who = [slot.mechanic?.name, slot.bay?.name ?? (slot.requiresBay ? 'necesita elevador' : null)]
              .filter(Boolean)
              .join(' · ')
            const chip = STATUS_CHIP[slot.status]
            // Colocada = con hora o solo con día: sin fecha es lo único que avisa en amarillo.
            const placed = Boolean(slot.startAt) || isDayOnly(slot)
            return (
              <li key={slot.id} className={cn('rounded-2xl border bg-card shadow-sm', slot.status === 'DONE' && 'opacity-70')}>
                <div className="flex items-start gap-2 px-3 py-2.5 md:gap-3 md:px-4 md:py-3">
                  <span className={cn('mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full', STATUS_DOT[slot.status])} aria-hidden="true" />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm font-semibold text-foreground">
                      <span className="break-words">
                        {position} · {slot.label}
                      </span>
                      {slot.isPinned ? <Pin className="h-3 w-3 text-muted-foreground" aria-label="Fijada a mano" /> : null}
                      {chip ? (
                        <span className={cn('rounded-full border px-2 py-0.5 text-[11px] font-medium', chip)}>
                          {WORK_SLOT_STATUS_LABELS[slot.status]}
                        </span>
                      ) : null}
                    </p>
                    <p className={cn('text-sm', placed ? 'text-muted-foreground' : 'font-medium text-warning')}>
                      {formatVisitWhen(slot)} · {formatDurationShort(slot.durationMinutes)}
                      {!placed && slot.waitingReason ? ` · ${WAITING_REASON_LABELS[slot.waitingReason]}` : ''}
                    </p>
                    {who ? <p className="text-xs text-muted-foreground">{who}</p> : null}
                  </div>
                  {editable ? (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        className="h-11 w-11 gap-1.5 px-0 md:w-auto md:px-3 lg:h-[30px]"
                        onClick={() => setTarget({ mode: 'edit', slot })}
                        title={placed ? 'Reprogramar visita' : 'Planificar visita'}
                      >
                        <CalendarClock className="h-4 w-4" aria-hidden="true" />
                        <span className="hidden md:inline">{placed ? 'Reprogramar' : 'Planificar'}</span>
                        <span className="sr-only md:hidden">{placed ? 'Reprogramar' : 'Planificar'}</span>
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        className="h-11 w-11 px-0 text-destructive hover:text-destructive lg:h-[30px] lg:w-[30px]"
                        aria-label={`Quitar ${slot.label}`}
                        title="Quitar visita"
                        onClick={() => void remove(slot)}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </div>
                  ) : null}
                </div>
              </li>
            )
          })}
        </ol>
      ) : null}

      <SlotPlannerDialog
        target={target}
        title={target?.mode === 'create' ? 'Añadir visita' : undefined}
        onOpenChange={(open) => !open && setTarget(null)}
      />
    </section>
  )
}
