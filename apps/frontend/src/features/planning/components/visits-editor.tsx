import { useEffect, useId, useRef, useState } from 'react'
import { AlertTriangle, CalendarClock, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { DayPlanner, type PlannerDraft } from '@/features/planning/components/day-planner'
import { useCapacityResources } from '@/features/planning/hooks/use-planning'
import { WORK_SLOT_STATUS_LABELS } from '@/features/planning/model/labels'
import {
  clearVisitTime,
  isVisitDated,
  isVisitDayOnly,
  isVisitLocked,
  isVisitPlaced,
  newVisit,
  splitVisit,
  VISIT_LABEL_MAX,
  visitStartIso,
  type VisitDraft,
} from '@/features/planning/lib/visits'
import type { PlacementConflict } from '@/features/planning/model/types'
import { CharCount } from '@/shared/ui/char-count'
import { DateInput } from '@/shared/ui/date-input'
import { DurationInput } from '@/shared/ui/duration-input'
import { TimeInput } from '@/shared/ui/time-input'
import { formatDurationShort } from '@/shared/lib/date-time'
import { cn } from '@/lib/utils'

type ConflictsApi = {
  conflictsFor: (key: string) => PlacementConflict[]
  endFor: (key: string) => string | null
}

/**
 * Visitas de una cita u OT (una o varias, con o sin fecha) con un único panel
 * "Agenda del día" que sigue a la visita que se está editando.
 */
export function VisitsEditor({
  visits,
  onChange,
  conflicts,
  errors = {},
  labelErrors = {},
  onRowBlur,
  excludeSlotIds,
  servicesMinutes,
  firstLabelPlaceholder = 'Visita',
  allowRemoveAll = false,
  title = 'Visitas',
  description,
  showSummary = true,
  newVisitDefaults,
  allowAdd = true,
  allowRemove = true,
  allowUnscheduledFirst = false,
  initialActiveKey,
}: {
  visits: VisitDraft[]
  onChange: (next: VisitDraft[]) => void
  conflicts: ConflictsApi
  errors?: Record<string, string>
  /** Errores del nombre de cada visita (clave → mensaje): marcan el nombre y salen bajo la visita. */
  labelErrors?: Record<string, string>
  /** Se llama al salir del nombre, el día o la hora de una visita (para validar al salir del campo). */
  onRowBlur?: (index: number) => void
  /** Slots guardados que se están editando (no cuentan como ocupados en la agenda). */
  excludeSlotIds?: string[]
  /** Duración total de los servicios (resumen y duración por defecto de la primera visita). */
  servicesMinutes?: number
  firstLabelPlaceholder?: string
  allowRemoveAll?: boolean
  title?: string
  description?: string
  showSummary?: boolean
  newVisitDefaults?: Partial<VisitDraft>
  allowAdd?: boolean
  /** Mostrar la papelera (no en el diálogo de una sola visita). */
  allowRemove?: boolean
  /** La primera visita también puede quedarse sin fecha. */
  allowUnscheduledFirst?: boolean
  /** Visita activa al abrir (p. ej. la que se pulsó en la agenda); se desplaza a la vista. */
  initialActiveKey?: string | null
}) {
  const baseId = useId()
  const [activeKey, setActiveKey] = useState<string | null>(initialActiveKey ?? visits[0]?.key ?? null)
  const active = visits.find((visit) => visit.key === activeKey) ?? visits[0] ?? null
  const focusRef = useRef<HTMLDivElement | null>(null)
  const scrolledToFocus = useRef(false)

  // Las visitas de una cita pueden llegar después de montar el editor: se espera a que exista.
  useEffect(() => {
    if (scrolledToFocus.current || !initialActiveKey || !focusRef.current) return
    scrolledToFocus.current = true
    focusRef.current.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [initialActiveKey, visits])
  const resources = useCapacityResources()
  const usesMechanics = resources.data?.effectiveMode === 'MECHANICS' || resources.data?.effectiveMode === 'MIXED'

  const update = (key: string, patch: Partial<VisitDraft>) =>
    onChange(visits.map((visit) => (visit.key === key ? { ...visit, ...patch } : visit)))

  const addVisit = () => {
    const visit = newVisit({ label: 'Reparación', durationMinutes: 120, ...newVisitDefaults })
    onChange([...visits, visit])
    setActiveKey(visit.key)
  }

  const removeVisit = (key: string) => {
    const next = visits.filter((visit) => visit.key !== key)
    onChange(next)
    if (activeKey === key) setActiveKey(next[0]?.key ?? null)
  }

  const split = (key: string, maxMinutes: number) => {
    const index = visits.findIndex((visit) => visit.key === key)
    if (index < 0) return
    const parts = splitVisit(visits[index], maxMinutes)
    onChange([...visits.slice(0, index), ...parts, ...visits.slice(index + 1)])
  }

  const drafts: PlannerDraft[] = visits
    .filter((visit) => isVisitDated(visit) && !isVisitLocked(visit))
    .map((visit, index) => {
      const start = visitStartIso(visit)!
      const end =
        conflicts.endFor(visit.key) ?? new Date(new Date(start).getTime() + Math.max(5, visit.durationMinutes) * 60_000).toISOString()
      return {
        key: visit.key,
        label: visit.label.trim() || (index === 0 ? firstLabelPlaceholder : `Visita ${index + 1}`),
        start,
        end,
        active: visit.key === active?.key,
        conflicts: conflicts.conflictsFor(visit.key),
      }
    })

  const plannedMinutes = visits.reduce((sum, visit) => sum + visit.durationMinutes, 0)
  const missing = servicesMinutes ? servicesMinutes - plannedMinutes : 0
  const surplus = Math.max(0, -missing)
  // Lo que falta va a la primera visita que se puede cambiar; lo que sobra se quita de la que elija la persona.
  const missingTargetIndex = missing > 0 ? visits.findIndex((visit) => !isVisitLocked(visit)) : -1
  const missingTarget = missingTargetIndex >= 0 ? visits[missingTargetIndex] : null

  const planner = active ? (
    <DayPlanner
      date={active.date || null}
      durationMinutes={active.durationMinutes}
      requiresBay={active.requiresBay}
      mechanicId={usesMechanics ? active.mechanicId : null}
      excludeSlotIds={excludeSlotIds}
      drafts={drafts}
      onPickDay={isVisitLocked(active) ? undefined : (date) => update(active.key, { date, ...clearVisitTime() })}
      dayPicked={isVisitDayOnly(active)}
      onPick={
        isVisitLocked(active)
          ? undefined
          : (pick) =>
              update(active.key, {
                date: pick.date,
                time: pick.time,
                mechanicId: usesMechanics ? pick.mechanicId : active.mechanicId,
                bayId: pick.bayId ?? active.bayId,
              })
      }
      onSplit={isVisitLocked(active) ? undefined : (maxMinutes) => split(active.key, maxMinutes)}
    />
  ) : null

  return (
    <section className="space-y-3 rounded-surface border bg-background p-3 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2 text-sm font-medium text-foreground">
            <CalendarClock className="h-4 w-4 text-muted-foreground" />
            {title}
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {description ??
              'Elige día y hora o pulsa un hueco libre de la agenda; si el cliente no sabe la hora, pon solo el día. Si el trabajo necesita más de un día, añade otra visita; puedes dejarla sin fecha y organizarla cuando se sepa.'}
          </p>
        </div>
        {showSummary && servicesMinutes ? (
          <p className="text-xs text-muted-foreground">
            Servicios {formatDurationShort(servicesMinutes)} · Visitas {formatDurationShort(plannedMinutes)}
            {missing > 0 ? <span className="ml-1 font-medium text-warning">· faltan {formatDurationShort(missing)}</span> : null}
            {surplus > 0 ? <span className="ml-1 font-medium text-warning">· sobran {formatDurationShort(surplus)}</span> : null}
            {missingTarget ? (
              <button
                type="button"
                className="ml-2 font-medium text-foreground underline underline-offset-2 hover:text-primary"
                onClick={() => update(missingTarget.key, { durationMinutes: missingTarget.durationMinutes + missing })}
              >
                Añadir {formatDurationShort(missing)} a la visita {missingTargetIndex + 1}
              </button>
            ) : null}
          </p>
        ) : null}
      </div>

      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div className="min-w-0 space-y-2">
          {visits.map((visit, index) => {
            const isActive = visit.key === active?.key
            const locked = isVisitLocked(visit)
            const visitConflicts = conflicts.conflictsFor(visit.key)
            const warnings = visitConflicts.filter((conflict) => !conflict.info)
            const id = `${baseId}-${visit.key}`
            const canRemove = allowRemove && !locked && (allowRemoveAll || visits.length > 1)
            const visitError = errors[visit.key]
            const durationInvalid = Boolean(visitError) && visit.durationMinutes < 5
            const dateInvalid = Boolean(visitError) && !durationInvalid
            const errorId = `${id}-error`
            const labelError = labelErrors[visit.key]
            const labelErrorId = `${id}-label-error`
            const unscheduled = !locked && !isVisitPlaced(visit) && !visit.date && !visit.time
            const removable = showSummary && !locked ? Math.min(surplus, visit.durationMinutes - 5) : 0
            return (
              <div key={visit.key} className="space-y-2" ref={visit.key === initialActiveKey ? focusRef : undefined}>
                <div
                  className={cn(
                    'space-y-2 rounded-control border p-2.5 transition-colors',
                    isActive ? 'border-primary bg-primary/[0.03] ring-1 ring-primary/30' : unscheduled ? 'bg-muted/30' : 'bg-muted/10',
                    unscheduled && 'border-dashed',
                    warnings.length > 0 && 'border-destructive/50',
                  )}
                  onFocusCapture={() => setActiveKey(visit.key)}
                  onClick={() => setActiveKey(visit.key)}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        'inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-xs font-semibold',
                        unscheduled ? 'border border-dashed border-warning/60 bg-warning/10 text-warning' : 'bg-muted text-muted-foreground',
                      )}
                    >
                      {index + 1}
                    </span>
                    <Input
                      id={`${id}-label`}
                      value={visit.label}
                      maxLength={VISIT_LABEL_MAX}
                      disabled={locked}
                      placeholder={index === 0 ? firstLabelPlaceholder : 'Reparación, diagnosis…'}
                      aria-label={`Nombre de la visita ${index + 1}`}
                      aria-invalid={Boolean(labelError) || undefined}
                      aria-describedby={labelError ? labelErrorId : undefined}
                      onChange={(event) => update(visit.key, { label: event.target.value })}
                      onBlur={() => onRowBlur?.(index)}
                      className="h-10 min-w-0 flex-1 lg:h-10"
                    />
                    {unscheduled ? (
                      <span className="shrink-0 rounded-full border border-dashed border-warning/60 bg-warning/10 px-2 py-0.5 text-xs font-medium text-warning">
                        Sin fecha
                      </span>
                    ) : isVisitDayOnly(visit) && !locked ? (
                      <span className="shrink-0 rounded-full border border-dashed border-primary/60 bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                        Sin hora
                      </span>
                    ) : locked && visit.status ? (
                      <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                        {WORK_SLOT_STATUS_LABELS[visit.status]}
                      </span>
                    ) : null}
                    {allowRemove ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-10 w-10 shrink-0 text-destructive hover:text-destructive"
                      disabled={!canRemove}
                      title="Quitar visita"
                      onClick={(event) => {
                        event.stopPropagation()
                        removeVisit(visit.key)
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                      <span className="sr-only">Quitar visita {index + 1}</span>
                    </Button>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 sm:pl-8">
                    <DateInput
                      id={`${id}-date`}
                      value={visit.date}
                      disabled={locked}
                      aria-label={`Día de la visita ${index + 1}`}
                      aria-invalid={dateInvalid || undefined}
                      aria-describedby={dateInvalid ? errorId : undefined}
                      onChange={(event) => update(visit.key, { date: event.target.value })}
                      onBlur={() => onRowBlur?.(index)}
                      className="w-[9.75rem]"
                      inputClassName="h-9 lg:h-9"
                    />
                    <TimeInput
                      id={`${id}-time`}
                      step={900}
                      value={visit.time}
                      disabled={locked}
                      label={`Hora de la visita ${index + 1}`}
                      // Sin hora = visita de solo día: sin elevador asignado (D-362).
                      onChange={(time) => update(visit.key, time ? { time } : clearVisitTime())}
                      fieldClassName="w-[6.75rem] flex-none"
                      inputClassName="h-9 lg:h-9"
                    />
                    <DurationInput
                      variant="inline"
                      dense
                      label={`Duración de la visita ${index + 1}`}
                      invalid={durationInvalid}
                      value={visit.durationMinutes}
                      disabled={locked}
                      onChange={(minutes) => update(visit.key, { durationMinutes: minutes ?? 0, durationTouched: true })}
                    />
                    {usesMechanics ? (
                      <Select
                        aria-label={`Mecánico de la visita ${index + 1}`}
                        value={visit.mechanicId ?? ''}
                        disabled={locked}
                        onChange={(event) => update(visit.key, { mechanicId: event.target.value || null })}
                        className="h-9 w-auto min-w-[9rem] lg:h-9"
                      >
                        <option value="">Cualquier mecánico</option>
                        {resources.data?.mechanics.map((mechanic) => (
                          <option key={mechanic.id} value={mechanic.id}>
                            {mechanic.name}
                          </option>
                        ))}
                      </Select>
                    ) : null}
                    <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Switch
                        checked={visit.requiresBay}
                        // El elevador solo se pide si hay hora (D-362).
                        disabled={locked || !visit.time}
                        onCheckedChange={(requiresBay) => update(visit.key, { requiresBay })}
                        aria-label={`La visita ${index + 1} necesita elevador`}
                      />
                      Elevador
                    </label>
                    {!locked && (visit.date || visit.time) && (index > 0 || allowUnscheduledFirst) ? (
                      <button
                        type="button"
                        className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
                        onClick={() => update(visit.key, { date: '', ...clearVisitTime() })}
                      >
                        Dejar sin fecha
                      </button>
                    ) : null}
                  </div>

                  <div className="space-y-0.5 text-xs sm:pl-8">
                    {!locked ? (
                      <div className="flex items-start gap-2">
                        {labelError ? (
                          <p id={labelErrorId} className="min-w-0 flex-1 text-destructive">
                            {labelError}
                          </p>
                        ) : (
                          <span className="flex-1" />
                        )}
                        <CharCount value={visit.label} max={VISIT_LABEL_MAX} />
                      </div>
                    ) : null}
                    {locked ? (
                      <p className="font-medium text-muted-foreground">Ya empezada: no se puede reprogramar.</p>
                    ) : isVisitDayOnly(visit) ? (
                      <p className="text-muted-foreground">
                        Sin hora: cuenta en la carga del día. Podrás darle hora aquí, arrastrándola en la agenda o desde su ficha.
                      </p>
                    ) : !visit.date && !visit.time ? (
                      <p className="text-muted-foreground">Sin fecha: quedará en “Por organizar” hasta que la coloques.</p>
                    ) : null}
                    {index === 0 &&
                    !locked &&
                    servicesMinutes &&
                    (visit.durationTouched || visit.id) &&
                    visit.durationMinutes !== servicesMinutes ? (
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 text-muted-foreground underline underline-offset-2 hover:text-foreground"
                        onClick={() => update(visit.key, { durationTouched: false, durationMinutes: servicesMinutes })}
                      >
                        <RotateCcw className="h-3 w-3" /> Ajustar a los servicios ({formatDurationShort(servicesMinutes)})
                      </button>
                    ) : null}
                    {removable > 0 ? (
                      <button
                        type="button"
                        className="block text-muted-foreground underline underline-offset-2 hover:text-foreground"
                        onClick={() => update(visit.key, { durationMinutes: visit.durationMinutes - removable })}
                      >
                        Quitar {formatDurationShort(removable)} de la visita {index + 1}
                      </button>
                    ) : null}
                    {visitError ? <p id={errorId} className="text-destructive" role="alert">{visitError}</p> : null}
                    {warnings.map((conflict) => (
                      <p key={conflict.code + conflict.message} className="flex items-start gap-1 text-destructive">
                        <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                        {conflict.message}
                      </p>
                    ))}
                    {visitConflicts
                      .filter((conflict) => conflict.info)
                      .map((conflict) => (
                        <p key={conflict.code} className="text-muted-foreground">
                          {conflict.message}
                        </p>
                      ))}
                  </div>
                </div>
                {isActive ? <div className="lg:hidden">{planner}</div> : null}
              </div>
            )
          })}
          {allowAdd ? (
            <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={addVisit}>
              <Plus className="h-3.5 w-3.5" /> Añadir visita
            </Button>
          ) : null}
        </div>

        <div className="hidden min-w-0 lg:block">
          <div className="lg:sticky lg:top-0">{planner}</div>
        </div>
      </div>
    </section>
  )
}
