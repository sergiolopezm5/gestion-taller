import type { ReactNode } from 'react'
import { CheckCircle2, Clock, Pause, Play } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ShelfLetter } from '@/features/shelves/components/shelf-letter'
import { isAwaitingArrival } from '@/features/schedule/lib/agenda-items'
import { useSlotExecution } from '@/features/workflow/hooks/use-slot-execution'
import type { ShopDay, ShopDaySlot, ShopDayVehicle } from '@/features/workflow/model/shop-day-types'
import { formatClock, formatDurationShort, isDayOnly } from '@/shared/lib/date-time'
import { EmptyState } from '@/shared/ui/states'
import { useAppAlert } from '@/shared/ui/use-app-alert'
import { cn } from '@/lib/utils'

const MAX_JOBS = 3

type Phase = 'now' | 'paused' | 'next' | 'free'

function byStart(a: ShopDaySlot, b: ShopDaySlot) {
  return new Date(a.startAt ?? 0).getTime() - new Date(b.startAt ?? 0).getTime()
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <div>
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
        {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      </div>
      <ul className="space-y-3">{children}</ul>
    </section>
  )
}

/**
 * "Mis trabajos": lo que está haciendo el mecánico ahora, lo que tiene en
 * pausa y lo que le toca después, con botones grandes para empezar, pausar,
 * reanudar y terminar. También el trabajo sin mecánico que puede coger.
 */
export function MyDayView({
  day,
  userId,
  onOpenSlot,
}: {
  day: ShopDay
  userId: string
  onOpenSlot: (slot: ShopDaySlot) => void
}) {
  const execution = useSlotExecution()
  const { confirm } = useAppAlert()
  const vehicles = new Map(day.vehicles.map((vehicle) => [vehicle.workOrderId, vehicle]))
  const vehicleOf = (slot: ShopDaySlot) => (slot.workOrderId ? vehicles.get(slot.workOrderId) : undefined)
  const isRunning = (slot: ShopDaySlot) => vehicleOf(slot)?.runningTimer?.userId === userId

  const mine = day.slots.filter((slot) => slot.mechanic?.id === userId)
  const now = mine.filter((slot) => slot.status === 'IN_PROGRESS' && isRunning(slot))
  const paused = mine.filter((slot) => slot.status === 'IN_PROGRESS' && !isRunning(slot))
  const next = mine.filter((slot) => slot.status === 'PLANNED').sort(byStart)
  const done = mine.filter((slot) => slot.status === 'DONE').sort(byStart)
  const free = day.slots
    .filter((slot) => !slot.mechanic && slot.status === 'PLANNED' && slot.workOrder && !isAwaitingArrival(slot))
    .sort(byStart)
  // Citas del día sin hora que tengo yo. El servidor solo da el nombre del mecánico (no su id).
  const myName = day.lanes.find((lane) => lane.kind === 'MECHANIC' && lane.id === userId)?.name
  const dayOnly = myName ? (day.arrivalsWithoutTime ?? []).filter((arrival) => arrival.mechanicName === myName) : []
  // En otros días se consulta; solo se trabaja sobre el día de hoy.
  const canAct = day.isToday

  async function start(slot: ShopDaySlot) {
    const current = now[0]
    if (current && current.id !== slot.id) {
      const accepted = await confirm({
        tone: 'warning',
        title: 'Ya estás trabajando en otro coche',
        description: `Si empiezas este, se pausa ${current.vehicle.plate ?? current.label}.`,
        confirmAction: { label: 'Empezar este' },
      })
      if (!accepted) return
    }
    await execution.start(slot)
  }

  function renderCard(slot: ShopDaySlot, phase: Phase) {
    const vehicle = vehicleOf(slot)
    const awaiting = isAwaitingArrival(slot)
    const blocked = slot.workOrder?.status === 'WAITING_PARTS' || slot.workOrder?.status === 'PENDING_APPROVAL'
    const pendingJobs = vehicle?.jobs.filter((job) => !job.done) ?? []
    const big = phase === 'now' || phase === 'paused'
    return (
      <li
        key={slot.id}
        className={cn(
          'rounded-surface border bg-background shadow-card',
          big ? 'p-4' : 'p-3',
          phase === 'now' && 'border-success/60 ring-1 ring-success/30',
        )}
      >
        <button type="button" className="w-full text-left" onClick={() => onOpenSlot(slot)}>
          <div className="flex items-start justify-between gap-2">
            <span className={cn('font-mono font-bold text-foreground', big ? 'text-xl' : 'text-base')}>
              {slot.vehicle.plate ?? 'Sin matrícula'}
            </span>
            <span className="flex shrink-0 items-center gap-1.5 text-sm tabular-nums text-muted-foreground">
              {vehicle?.shelf ? <ShelfLetter code={vehicle.shelf.code} /> : null}
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              {!isDayOnly(slot) && slot.startAt ? formatClock(slot.startAt) : 'Sin hora'} · {formatDurationShort(slot.durationMinutes)}
            </span>
          </div>
          {slot.vehicle.label ? <p className="text-sm text-muted-foreground">{slot.vehicle.label}</p> : null}
          <p className="mt-1 break-words font-medium text-foreground">{titleOf(slot, vehicle)}</p>
        </button>

        {pendingJobs.length > 0 ? (
          <ul className="mt-2 space-y-0.5 text-sm text-foreground">
            {pendingJobs.slice(0, MAX_JOBS).map((job) => (
              <li key={job.id} className="flex gap-1.5">
                <span aria-hidden="true">•</span>
                <span className="break-words">{job.name}</span>
              </li>
            ))}
            {pendingJobs.length > MAX_JOBS ? (
              <li className="text-xs text-muted-foreground">y {pendingJobs.length - MAX_JOBS} más</li>
            ) : null}
          </ul>
        ) : null}

        {phase === 'paused' ? <p className="mt-2 text-sm text-muted-foreground">En pausa: el cronómetro está parado.</p> : null}
        {awaiting ? <p className="mt-2 text-sm text-primary">El coche aún no ha llegado.</p> : null}
        {blocked ? (
          <p className="mt-2 text-sm text-warning">
            Parado: {vehicle?.blockedReason || (slot.workOrder?.status === 'WAITING_PARTS' ? 'esperando piezas' : 'esperando aprobación del cliente')}
          </p>
        ) : null}

        {canAct && !awaiting && !blocked ? (
          <div className="mt-3 grid grid-cols-2 gap-2">
            {phase === 'now' ? (
              <>
                <Button type="button" size="lg" variant="outline" className="gap-2" disabled={execution.isPending} onClick={() => void execution.pause(slot)}>
                  <Pause className="h-5 w-5" aria-hidden="true" /> Pausar
                </Button>
                <Button type="button" size="lg" className="gap-2" disabled={execution.isPending} onClick={() => void execution.complete(slot)}>
                  <CheckCircle2 className="h-5 w-5" aria-hidden="true" /> Terminar
                </Button>
              </>
            ) : phase === 'paused' ? (
              <>
                <Button type="button" size="lg" className="gap-2" disabled={execution.isPending} onClick={() => void start(slot)}>
                  <Play className="h-5 w-5" aria-hidden="true" /> Reanudar
                </Button>
                <Button type="button" size="lg" variant="outline" className="gap-2" disabled={execution.isPending} onClick={() => void execution.complete(slot)}>
                  <CheckCircle2 className="h-5 w-5" aria-hidden="true" /> Terminar
                </Button>
              </>
            ) : (
              <Button
                type="button"
                size="lg"
                variant={phase === 'free' ? 'outline' : 'default'}
                className="col-span-2 gap-2"
                disabled={execution.isPending}
                onClick={() => void start(slot)}
              >
                <Play className="h-5 w-5" aria-hidden="true" /> {phase === 'free' ? 'Coger y empezar' : 'Empezar'}
              </Button>
            )}
          </div>
        ) : null}
      </li>
    )
  }

  const nothing = now.length + paused.length + next.length + dayOnly.length === 0

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-2xl space-y-6 p-3 md:p-4">
        {now.length > 0 ? <Section title="Ahora">{now.map((slot) => renderCard(slot, 'now'))}</Section> : null}
        {paused.length > 0 ? <Section title="En pausa">{paused.map((slot) => renderCard(slot, 'paused'))}</Section> : null}
        {next.length > 0 ? (
          <Section title={day.isToday ? 'Después' : 'Planificado'}>{next.map((slot) => renderCard(slot, 'next'))}</Section>
        ) : null}
        {dayOnly.length > 0 ? (
          <Section title="Sin hora" hint="Citas de hoy sin hora fija: llegarán en algún momento del día.">
            {dayOnly.map((arrival) => (
              <li key={arrival.appointmentId} className="rounded-surface border bg-background p-3 shadow-card">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-mono text-base font-bold text-foreground">{arrival.plate ?? 'Sin matrícula'}</span>
                  <span className="flex shrink-0 items-center gap-1.5 text-sm tabular-nums text-muted-foreground">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    Sin hora{arrival.durationMinutes ? ` · ${formatDurationShort(arrival.durationMinutes)}` : ''}
                  </span>
                </div>
                {arrival.vehicleLabel ? <p className="text-sm text-muted-foreground">{arrival.vehicleLabel}</p> : null}
                <p className="mt-1 break-words font-medium text-foreground">
                  {arrival.title || arrival.jobs[0]?.name || 'Cita'}
                </p>
              </li>
            ))}
          </Section>
        ) : null}
        {nothing ? (
          <EmptyState
            title={day.isToday ? 'No tienes trabajo pendiente hoy' : 'No tienes trabajo asignado ese día'}
            subtitle={free.length > 0 && day.isToday ? 'Puedes coger uno de los trabajos sin mecánico.' : 'Pregunta al jefe de taller.'}
          />
        ) : null}
        {free.length > 0 ? (
          <Section title="Puedes cogerlo" hint="Trabajo planificado sin mecánico.">
            {free.map((slot) => renderCard(slot, 'free'))}
          </Section>
        ) : null}
        {done.length > 0 ? (
          <section className="space-y-1">
            <h3 className="text-sm font-semibold text-muted-foreground">{day.isToday ? 'Hecho hoy' : 'Hecho'}</h3>
            <ul className="space-y-1 text-sm text-muted-foreground">
              {done.map((slot) => (
                <li key={slot.id} className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                  <span className="font-mono font-semibold">{slot.vehicle.plate ?? 'Sin matrícula'}</span>
                  <span className="truncate">· {slot.label}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </div>
  )
}

function titleOf(slot: ShopDaySlot, vehicle: ShopDayVehicle | undefined) {
  const title = vehicle?.title?.trim()
  if (title && title !== slot.label) return `${title} · ${slot.label}`
  return title || slot.label
}
