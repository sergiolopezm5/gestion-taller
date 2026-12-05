import { useMemo, useState, type ReactNode } from 'react'
import { useMutation } from '@tanstack/react-query'
import { AlertTriangle, CalendarCheck, Car, ChevronLeft, ChevronRight, Clock3, Coffee, Search, Wrench } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { getSlotSuggestionsRequest } from '@/features/planning/api/planning-api'
import { useDayPlan } from '@/features/planning/hooks/use-planning'
import { loadTone } from '@/features/planning/lib/capacity-display'
import { localDateTimeParts } from '@/features/planning/lib/visits'
import type { DayPlan, DayPlanGap, PlacementConflict, WorkSlot } from '@/features/planning/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import { addDays, formatClock, formatDurationShort, formatRelativeDay, parseLocalDate, toDateOnly } from '@/shared/lib/date-time'
import { cn } from '@/lib/utils'

/** Una visita del formulario que se dibuja sobre la agenda del día. */
export type PlannerDraft = {
  key: string
  label: string
  start: string
  end: string
  active: boolean
  conflicts: PlacementConflict[]
}

export type PlannerPick = { date: string; time: string; mechanicId: string | null; bayId: string | null }

const HATCH = {
  backgroundImage:
    'repeating-linear-gradient(135deg, hsl(var(--muted-foreground) / 0.18) 0 4px, transparent 4px 8px)',
} as const

const ms = (value: string) => new Date(value).getTime()
const range = (start: string, end: string) => `${formatClock(start)}–${formatClock(end)}`

function shiftDate(date: string, days: number) {
  return toDateOnly(addDays(new Date(`${date}T12:00:00`), days))
}

/**
 * "Agenda del día" con huecos libres bien calculados (horario, descansos,
 * capacidad y la duración de la visita): ver lo reservado y elegir hueco.
 */
export function DayPlanner({
  date,
  durationMinutes,
  requiresBay = false,
  mechanicId = null,
  excludeSlotIds,
  drafts = [],
  onPick,
  onPickDay,
  dayOnly = false,
  onSplit,
  className,
}: {
  /** Día de la visita activa (YYYY-MM-DD); sin fecha se muestra hoy. */
  date: string | null
  durationMinutes: number
  requiresBay?: boolean
  mechanicId?: string | null
  excludeSlotIds?: string[]
  drafts?: PlannerDraft[]
  onPick?: (pick: PlannerPick) => void
  /** La visita es de solo día (sin hora): no se elige hueco, se elige el día. */
  dayOnly?: boolean
  /** Elegir el día que se está viendo (solo con `dayOnly`). */
  onPickDay?: (date: string) => void
  /** La visita no cabe en una jornada: ofrecer dividirla. */
  onSplit?: (maxMinutes: number) => void
  className?: string
}) {
  const [viewDate, setViewDate] = useState(date || toDateOnly())
  const [syncedDate, setSyncedDate] = useState(date)
  // Sin fecha: se empieza en el primer día abierto (no en un sábado cerrado) hasta que se navegue a mano.
  const [autoSkip, setAutoSkip] = useState(!date)
  const [skipped, setSkipped] = useState(0)
  if (date !== syncedDate) {
    setSyncedDate(date)
    if (date) {
      setViewDate(date)
      setAutoSkip(false)
    } else {
      setAutoSkip(true)
      setSkipped(0)
    }
  }
  const goTo = (next: string | ((current: string) => string)) => {
    setAutoSkip(false)
    setViewDate(next)
  }
  const [highlight, setHighlight] = useState<string | null>(null)
  const [searchMessage, setSearchMessage] = useState<string | null>(null)
  const [tooLongMinutes, setTooLongMinutes] = useState<number | null>(null)

  const planQuery = useDayPlan({
    date: viewDate,
    durationMinutes: Math.max(5, Math.round(durationMinutes)),
    requiresBay,
    mechanicId,
    excludeSlotIds,
  })
  const plan = planQuery.data?.date === viewDate ? planQuery.data : undefined
  if (autoSkip && plan?.isClosed && skipped < 14) {
    setSkipped(skipped + 1)
    setViewDate(shiftDate(viewDate, 1))
  }

  const findFirst = useMutation({
    mutationFn: () =>
      getSlotSuggestionsRequest({
        durationMinutes: Math.max(5, Math.round(durationMinutes)),
        requiresBay,
        mechanicId: mechanicId ?? undefined,
        fromDate: viewDate < toDateOnly() ? toDateOnly() : viewDate,
        limit: 1,
        horizonDays: 45,
        excludeSlotIds,
      }),
    onSuccess: (result) => {
      const first = result.suggestions[0]
      if (first) {
        goTo(first.date)
        setHighlight(first.gapStart ?? first.startAt)
        setSearchMessage(null)
        setTooLongMinutes(null)
      } else if (result.reason === 'TOO_LONG_FOR_A_DAY') {
        setTooLongMinutes(result.maxDailyMinutes)
        setSearchMessage(null)
      } else {
        setSearchMessage('No hay ningún hueco libre para esta duración en las próximas semanas.')
      }
    },
    onError: (error) => setSearchMessage(getErrorMessage(error)),
  })

  const dayDrafts = drafts.filter((draft) => localDateTimeParts(draft.start).date === viewDate)
  const pick = (gap: DayPlanGap) => {
    if (!gap.fit || !onPick) return
    const parts = localDateTimeParts(gap.fit.start)
    onPick({ date: parts.date, time: parts.time, mechanicId: gap.fit.mechanicId, bayId: gap.fit.bayId })
    setHighlight(null)
  }

  const longerThanDay = plan?.request.reason === 'LONGER_THAN_DAY' ? plan.request.maxDailyMinutes : tooLongMinutes

  return (
    <div className={cn('min-w-0 space-y-3 rounded-surface border bg-muted/20 p-3', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2 text-sm font-semibold">
          <Clock3 className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          Agenda del día
        </div>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            aria-label="Día anterior"
            onClick={() => goTo((current) => shiftDate(current, -1))}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="min-w-[7.5rem] text-center text-sm font-medium first-letter:uppercase">
            {formatRelativeDay(parseLocalDate(viewDate))}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            aria-label="Día siguiente"
            onClick={() => goTo((current) => shiftDate(current, 1))}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {plan ? <LoadSummary plan={plan} /> : null}

      <div className="flex flex-wrap items-center gap-2">
        {dayOnly ? (
          onPickDay ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5"
              disabled={date === viewDate}
              onClick={() => onPickDay(viewDate)}
            >
              <CalendarCheck className="h-3.5 w-3.5" />
              {date === viewDate ? 'Día elegido' : 'Elegir este día'}
            </Button>
          ) : null
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5"
            disabled={findFirst.isPending}
            onClick={() => findFirst.mutate()}
          >
            <Search className="h-3.5 w-3.5" />
            {findFirst.isPending ? 'Buscando…' : 'Buscar primer hueco'}
          </Button>
        )}
        <span className="text-xs text-muted-foreground">
          Para {formatDurationShort(durationMinutes)}
          {dayOnly ? ' sin hora' : requiresBay ? ' con elevador' : ''}
        </span>
      </div>
      {searchMessage ? <p className="text-xs text-muted-foreground">{searchMessage}</p> : null}
      {longerThanDay ? (
        <div className="flex flex-wrap items-center gap-2 rounded-control border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-foreground">
          <AlertTriangle className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            Dura más que una jornada ({formatDurationShort(longerThanDay)}): no cabe en un día. Divídela en varias visitas.
          </span>
          {onSplit ? (
            <Button type="button" size="sm" variant="outline" onClick={() => onSplit(longerThanDay)}>
              Dividir en visitas
            </Button>
          ) : null}
        </div>
      ) : null}

      {!plan ? (
        <p className="rounded-control border border-dashed bg-background/70 p-4 text-center text-sm text-muted-foreground">
          {planQuery.error ? getErrorMessage(planQuery.error) : 'Cargando agenda…'}
        </p>
      ) : plan.isClosed ? (
        <p className="rounded-control border border-dashed bg-background/70 p-4 text-center text-sm text-muted-foreground">
          El taller está cerrado ese día.
        </p>
      ) : (
        <>
          <DayBar plan={plan} drafts={dayDrafts} highlight={highlight} onPickGap={onPick ? pick : undefined} />
          <DayOnlyList items={plan.dayOnlyItems ?? []} />
          <DayRows plan={plan} drafts={dayDrafts} highlight={highlight} onPickGap={onPick ? pick : undefined} />
        </>
      )}
    </div>
  )
}

/** Visitas del día sin hora: cuentan en la carga pero no ocupan un hueco. */
function DayOnlyList({ items }: { items: WorkSlot[] }) {
  if (items.length === 0) return null
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-muted-foreground">Sin hora ese día</p>
      {items.map((item) => {
        const vehicle = [item.vehicle.label, item.vehicle.plate].filter(Boolean).join(' · ')
        return (
          <div key={item.id} className="rounded-control border border-dashed border-primary/50 bg-primary/5 px-2.5 py-2">
            <p className="truncate text-sm font-semibold">{item.appointment?.title ?? item.label}</p>
            <p className="truncate text-xs text-muted-foreground">
              {[formatDurationShort(item.durationMinutes), vehicle, item.mechanic?.name].filter(Boolean).join(' · ')}
            </p>
          </div>
        )
      })}
    </div>
  )
}

function LoadSummary({ plan }: { plan: DayPlan }) {
  const percent = Math.min(100, plan.load.loadPercent)
  const dayOnlyMinutes = plan.load.dayOnlyMinutes ?? 0
  const totalMinutes = plan.load.totalMinutes ?? plan.load.bookedMinutes
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
        <span className="text-muted-foreground">
          Reservado <span className="font-semibold text-foreground">{formatDurationShort(totalMinutes)}</span> de{' '}
          {formatDurationShort(plan.load.availableMinutes)}
          {dayOnlyMinutes > 0 ? ` (${formatDurationShort(dayOnlyMinutes)} sin hora)` : ''}
          {' · '}
          <span className={cn('font-medium', plan.load.freeMinutes > 0 ? 'text-success' : 'text-destructive')}>
            {plan.load.freeMinutes > 0 ? `${formatDurationShort(plan.load.freeMinutes)} libres` : 'sin horas libres'}
          </span>
        </span>
        {plan.overbooked ? (
          <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] font-semibold text-destructive">
            Sobrecargado
          </span>
        ) : null}
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted" title={`${plan.load.loadPercent}% ocupado`}>
        <div className={cn('h-full rounded-full', loadTone(plan.load.loadPercent))} style={{ width: `${percent}%` }} />
      </div>
    </div>
  )
}

function useWindow(plan: DayPlan, drafts: PlannerDraft[]) {
  return useMemo(() => {
    const times = [
      ...plan.shop.spans.flatMap((span) => [ms(span.start), ms(span.end)]),
      ...plan.items.flatMap((item) => [ms(item.start), ms(item.end)]),
      ...drafts.flatMap((draft) => [ms(draft.start), ms(draft.end)]),
    ]
    if (times.length === 0) {
      const base = new Date(`${plan.date}T08:00:00`).getTime()
      return { start: base, end: base + 12 * 3_600_000 }
    }
    return { start: Math.min(...times), end: Math.max(...times) }
  }, [plan, drafts])
}

/** Barra horizontal del día: horario, descansos, ocupado, huecos y la visita en edición. */
function DayBar({
  plan,
  drafts,
  highlight,
  onPickGap,
}: {
  plan: DayPlan
  drafts: PlannerDraft[]
  highlight: string | null
  onPickGap?: (gap: DayPlanGap) => void
}) {
  const bounds = useWindow(plan, drafts)
  const width = Math.max(1, bounds.end - bounds.start)
  const pos = (start: string, end: string) => ({
    left: `${((ms(start) - bounds.start) / width) * 100}%`,
    width: `${Math.max(0.6, ((ms(end) - ms(start)) / width) * 100)}%`,
  })
  const labels = [...new Set(plan.shop.spans.flatMap((span) => [span.start, span.end]))]

  return (
    <div aria-hidden="true" className="space-y-1">
      <div className="relative h-8 overflow-hidden rounded-md" style={HATCH}>
        {plan.shop.working.map((span) => (
          <div key={span.start} className="absolute inset-y-0 bg-background" style={pos(span.start, span.end)} />
        ))}
        {plan.gaps.map((gap) => (
          <button
            key={gap.start}
            type="button"
            tabIndex={-1}
            disabled={!gap.fit || !onPickGap}
            onClick={() => onPickGap?.(gap)}
            title={gap.fit ? `Libre ${range(gap.start, gap.end)} · elegir ${formatClock(gap.fit.start)}` : `Libre ${range(gap.start, gap.end)}`}
            className={cn(
              'absolute inset-y-1 rounded-sm border border-dashed border-success/60 bg-success/10',
              gap.fit && onPickGap ? 'cursor-pointer hover:bg-success/25' : 'cursor-default opacity-60',
              highlight && ms(highlight) >= ms(gap.start) && ms(highlight) < ms(gap.end) && 'ring-2 ring-success',
            )}
            style={pos(gap.start, gap.end)}
          />
        ))}
        {plan.items.flatMap((item) =>
          item.segments.map((segment) => (
            <div
              key={`${item.slotId}-${segment.start}`}
              className={cn(
                'absolute inset-y-1 rounded-sm',
                item.isExcluded ? 'bg-foreground/20' : item.conflicts.includes('CAPACITY_FULL') ? 'bg-destructive/70' : 'bg-foreground/70',
              )}
              style={pos(segment.start, segment.end)}
            />
          )),
        )}
        {drafts.map((draft) => (
          <div
            key={draft.key}
            className={cn(
              'absolute inset-y-0.5 rounded-sm ring-2',
              draft.conflicts.some((c) => !c.info) ? 'bg-destructive/25 ring-destructive' : 'bg-primary/25 ring-primary',
              !draft.active && 'opacity-60',
            )}
            style={pos(draft.start, draft.end)}
          />
        ))}
      </div>
      <div className="relative h-3.5 text-[10px] tabular-nums text-muted-foreground">
        {labels.map((label) => {
          const left = ((ms(label) - bounds.start) / width) * 100
          return (
            <span
              key={label}
              className="absolute -translate-x-1/2"
              style={{ left: `${Math.min(97, Math.max(3, left))}%` }}
            >
              {formatClock(label)}
            </span>
          )
        })}
      </div>
    </div>
  )
}

type Row = { start: number; order: number; node: ReactNode; key: string }

/** Lista cronológica: trabajos reservados, huecos libres, descansos y las visitas del formulario. */
function DayRows({
  plan,
  drafts,
  highlight,
  onPickGap,
}: {
  plan: DayPlan
  drafts: PlannerDraft[]
  highlight: string | null
  onPickGap?: (gap: DayPlanGap) => void
}) {
  const rows: Row[] = []

  for (const item of plan.items) {
    const title = item.appointment?.title ?? (item.workOrder ? `OT ${item.workOrder.internalNumber} · ${item.label}` : item.label)
    const vehicle = [item.vehicle.label, item.vehicle.plate].filter(Boolean).join(' · ')
    const people = [item.mechanic?.name, item.bay?.name].filter(Boolean).join(' · ')
    const overlapping = item.conflicts.includes('CAPACITY_FULL')
    rows.push({
      key: `item-${item.slotId}`,
      start: ms(item.start),
      order: 1,
      node: (
        <div
          className={cn(
            'grid min-w-0 grid-cols-[64px_minmax(0,1fr)] gap-2.5 rounded-control border bg-background p-2',
            item.isExcluded && 'border-dashed opacity-60',
            overlapping && 'border-destructive/50',
          )}
        >
          <div className="rounded-control bg-foreground px-1.5 py-1 text-center text-background">
            <p className="font-mono text-sm font-semibold leading-none tabular-nums">{formatClock(item.start)}</p>
            <p className="mt-1 text-[10px] opacity-75">{formatDurationShort(item.durationMinutes)}</p>
          </div>
          <div className="min-w-0 space-y-0.5">
            <p className="truncate text-sm font-semibold leading-snug">
              {title}
              {item.isExcluded ? <span className="ml-1 text-xs font-normal text-muted-foreground">(hora actual de esta visita)</span> : null}
            </p>
            {vehicle ? (
              <p className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                <Car className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="truncate">{vehicle}</span>
              </p>
            ) : null}
            {people || item.segments.length > 1 ? (
              <p className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                {people ? <Wrench className="h-3 w-3 shrink-0" aria-hidden="true" /> : null}
                <span className="truncate">
                  {[people, item.segments.length > 1 ? `hasta ${formatClock(item.end)} (tras el descanso)` : null]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </p>
            ) : null}
            {overlapping ? <p className="text-xs font-medium text-destructive">Solapada: no hay capacidad libre a esa hora</p> : null}
          </div>
        </div>
      ),
    })
  }

  for (const gap of plan.gaps) {
    const highlighted = highlight !== null && ms(highlight) >= ms(gap.start) && ms(highlight) < ms(gap.end)
    const resources =
      gap.freeResources.length > 0
        ? gap.freeResources.map((resource) => resource.name).join(', ')
        : gap.totalLanes > 1
          ? `${gap.freeLanes.min === gap.freeLanes.max ? gap.freeLanes.min : `${gap.freeLanes.min}–${gap.freeLanes.max}`} de ${gap.totalLanes} puestos libres`
          : null
    rows.push({
      key: `gap-${gap.start}`,
      start: ms(gap.start),
      order: 2,
      node: (
        <div
          className={cn(
            'flex flex-wrap items-center gap-x-3 gap-y-1 rounded-control border border-dashed border-success/50 bg-success/5 px-2.5 py-2',
            highlighted && 'ring-2 ring-success',
          )}
        >
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-success">
              Libre {range(gap.start, gap.end)} · {formatDurationShort(gap.minutes)}
            </p>
            {resources ? <p className="truncate text-xs text-muted-foreground">{resources}</p> : null}
          </div>
          {gap.fit ? (
            onPickGap ? (
              <Button type="button" size="sm" variant="outline" className="h-8 border-success/50" onClick={() => onPickGap(gap)}>
                Elegir {formatClock(gap.fit.start)}
                {gap.fit.crossesBreak ? ' (sigue tras el descanso)' : ''}
              </Button>
            ) : null
          ) : (
            <span className="text-xs text-muted-foreground">
              {plan.request.durationMinutes ? `No cabe (${formatDurationShort(plan.request.durationMinutes)})` : ''}
            </span>
          )}
        </div>
      ),
    })
  }

  for (const pause of plan.shop.breaks) {
    rows.push({
      key: `break-${pause.start}`,
      start: ms(pause.start),
      order: 0,
      node: (
        <p className="flex items-center gap-1.5 px-1 text-xs text-muted-foreground">
          <Coffee className="h-3.5 w-3.5" aria-hidden="true" />
          {range(pause.start, pause.end)} · Descanso
        </p>
      ),
    })
  }

  for (const closure of plan.closures) {
    rows.push({
      key: `closure-${closure.id}`,
      start: ms(closure.start),
      order: 0,
      node: (
        <p className="rounded-control px-2 py-1.5 text-xs text-muted-foreground" style={HATCH}>
          {range(closure.start, closure.end)} · {closure.title}
        </p>
      ),
    })
  }

  for (const absence of plan.absences) {
    rows.push({
      key: `absence-${absence.id}`,
      start: ms(absence.start),
      order: 0,
      node: (
        <p className="rounded-control px-2 py-1.5 text-xs text-muted-foreground" style={HATCH}>
          {range(absence.start, absence.end)} · {absence.title}
        </p>
      ),
    })
  }

  for (const draft of drafts) {
    const warnings = draft.conflicts.filter((conflict) => !conflict.info)
    const info = draft.conflicts.filter((conflict) => conflict.info)
    rows.push({
      key: `draft-${draft.key}`,
      start: ms(draft.start),
      order: 3,
      node: (
        <div
          className={cn(
            'rounded-control border-2 px-2.5 py-2',
            warnings.length ? 'border-destructive/60 bg-destructive/5' : 'border-primary/60 bg-primary/5',
            !draft.active && 'opacity-70',
          )}
        >
          <p className="text-sm font-semibold">
            {draft.active ? 'Esta visita' : draft.label} · {range(draft.start, draft.end)}
          </p>
          {warnings.map((conflict) => (
            <p key={conflict.code + conflict.message} className="text-xs text-destructive">
              {conflict.message}
            </p>
          ))}
          {info.map((conflict) => (
            <p key={conflict.code} className="text-xs text-muted-foreground">
              {conflict.message}
            </p>
          ))}
        </div>
      ),
    })
  }

  rows.sort((a, b) => a.start - b.start || a.order - b.order)

  if (rows.length === 0) {
    return (
      <p className="rounded-control border border-dashed bg-background/70 p-4 text-center text-sm text-muted-foreground">
        {plan.isPast ? 'Día pasado sin trabajos.' : 'Sin trabajos agendados para este día.'}
      </p>
    )
  }

  return (
    <div className="max-h-[22rem] space-y-1.5 overflow-y-auto pr-0.5">
      {plan.isPast ? <p className="text-xs text-muted-foreground">Día pasado: solo se muestra lo que hubo.</p> : null}
      {rows.map((row) => (
        <div key={row.key}>{row.node}</div>
      ))}
    </div>
  )
}
