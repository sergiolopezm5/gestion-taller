import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, CalendarCheck2, Car, CheckCircle2, Repeat, Search } from 'lucide-react'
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
import { Select } from '@/components/ui/select'
import { applyCalendarImportRequest } from '@/features/calendarIntegrations/api/calendar-integrations-api'
import {
  IMPORT_CHOICE_OPTIONS,
  type ImportChoice,
  type ImportRowState,
  choiceEventType,
  initialRowState,
  isSelectable,
  toApplyRow,
  withChecked,
  withChoice,
  withMechanic,
} from '@/features/calendarIntegrations/model/import-rows'
import type {
  CalendarImportPreview,
  CalendarImportPreviewRow,
  CalendarImportResult,
} from '@/features/calendarIntegrations/model/types'
import { invalidatePlanning, useCapacityResources } from '@/features/planning/hooks/use-planning'
import { getErrorMessage } from '@/shared/api/http-client'
import { useDirtyGuard } from '@/shared/ui/use-dirty-guard'
import { queryClient } from '@/shared/api/query-client'
import { cn } from '@/lib/utils'

type Filter = 'ALL' | 'APPOINTMENTS' | 'EVENTS' | 'UNCHECKED' | 'DUPLICATES' | 'IMPORTED'

const PAGE_SIZE = 150

function formatWhen(row: CalendarImportPreviewRow, timeZone: string) {
  const start = new Date(row.startAt)
  const day = start.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone })
  if (row.allDay) return { day, time: 'Todo el día' }
  const clock = (value: Date) => value.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone })
  return { day, time: `${clock(start)}–${clock(new Date(row.endAt))}` }
}

function formatMoment(iso: string, timeZone: string) {
  return new Date(iso).toLocaleString('es-ES', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
  })
}

/** Revisión editable de lo que se va a importar a la Agenda. */
export function ImportReviewDialog({
  preview,
  open,
  onOpenChange,
}: {
  preview: CalendarImportPreview
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const navigate = useNavigate()
  const resources = useCapacityResources()
  const mechanics = resources.data?.mechanics ?? []
  const [states, setStates] = useState<Record<string, ImportRowState>>(() =>
    Object.fromEntries(preview.rows.map((row) => [row.key, initialRowState(row)])),
  )
  const [filter, setFilter] = useState<Filter>('ALL')
  const [search, setSearch] = useState('')
  const [limit, setLimit] = useState(PAGE_SIZE)
  const [isImporting, setIsImporting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<CalendarImportResult | null>(null)

  const counts = useMemo(() => {
    let pending = 0
    let appointments = 0
    let events = 0
    let unchecked = 0
    let duplicates = 0
    let checkedAppointments = 0
    let checkedEvents = 0
    for (const row of preview.rows) {
      if (!isSelectable(row)) continue
      const state = states[row.key]
      pending += 1
      if (row.possibleDuplicateOf) duplicates += 1
      if (state.choice === 'APPOINTMENT') appointments += 1
      else events += 1
      if (!state.checked) unchecked += 1
      else if (state.choice === 'APPOINTMENT') checkedAppointments += 1
      else checkedEvents += 1
    }
    return {
      pending,
      appointments,
      events,
      unchecked,
      duplicates,
      imported: preview.rows.length - pending,
      checkedAppointments,
      checkedEvents,
    }
  }, [preview.rows, states])

  const visibleRows = useMemo(() => {
    const term = search.trim().toLowerCase()
    return preview.rows.filter((row) => {
      const state = states[row.key]
      if (filter === 'IMPORTED' ? isSelectable(row) : !isSelectable(row)) return false
      if (filter === 'APPOINTMENTS' && state.choice !== 'APPOINTMENT') return false
      if (filter === 'EVENTS' && !state.choice.startsWith('EVENT:')) return false
      if (filter === 'UNCHECKED' && state.checked) return false
      if (filter === 'DUPLICATES' && !row.possibleDuplicateOf) return false
      if (!term) return true
      return `${row.title} ${row.description ?? ''} ${row.calendarName} ${row.plate ?? ''}`.toLowerCase().includes(term)
    })
  }, [preview.rows, states, filter, search])

  const shownRows = visibleRows.slice(0, limit)
  // «Seleccionar todo» y el cambio de tipo actúan solo sobre lo que se ve con el filtro activo.
  const selectableVisible = visibleRows.filter(isSelectable)
  const checkedVisible = selectableVisible.filter((row) => states[row.key].checked)
  const allVisibleChecked = selectableVisible.length > 0 && checkedVisible.length === selectableVisible.length
  const toImport = counts.checkedAppointments + counts.checkedEvents

  function update(key: string, next: (state: ImportRowState) => ImportRowState) {
    setStates((current) => ({ ...current, [key]: next(current[key]) }))
  }

  function setVisibleChecked(checked: boolean) {
    setStates((current) => {
      const next = { ...current }
      for (const row of selectableVisible) next[row.key] = withChecked(row, next[row.key], checked)
      return next
    })
  }

  function applyToChecked(choice: ImportChoice) {
    setStates((current) => {
      const next = { ...current }
      for (const row of checkedVisible) next[row.key] = withChoice(next[row.key], choice)
      return next
    })
  }

  async function runImport() {
    const rows = preview.rows
      .map((row) => toApplyRow(row, states[row.key]))
      .filter((row): row is NonNullable<typeof row> => Boolean(row))
    if (rows.length === 0) return
    setIsImporting(true)
    setError(null)
    try {
      // Por lotes para no enviar peticiones enormes.
      const total: CalendarImportResult = { appointments: 0, events: 0, skipped: 0, errors: [] }
      for (let index = 0; index < rows.length; index += 500) {
        const partial = await applyCalendarImportRequest(rows.slice(index, index + 500))
        total.appointments += partial.appointments
        total.events += partial.events
        total.skipped += partial.skipped
        total.errors.push(...partial.errors)
      }
      setResult(total)
      await Promise.all([
        invalidatePlanning(),
        queryClient.invalidateQueries({ queryKey: ['agenda-events'] }),
        queryClient.invalidateQueries({ queryKey: ['calendar-integrations'] }),
      ])
    } catch (nextError) {
      setError(getErrorMessage(nextError))
    } finally {
      setIsImporting(false)
    }
  }

  const filters: Array<{ value: Filter; label: string; count: number }> = [
    { value: 'ALL', label: 'Nuevos', count: counts.pending },
    { value: 'APPOINTMENTS', label: 'Citas de taller', count: counts.appointments },
    { value: 'EVENTS', label: 'Eventos', count: counts.events },
    { value: 'UNCHECKED', label: 'Sin marcar', count: counts.unchecked },
    { value: 'DUPLICATES', label: 'Posibles duplicados', count: counts.duplicates },
    { value: 'IMPORTED', label: 'Ya en la agenda', count: counts.imported },
  ]

  const guard = useDirtyGuard({
    open,
    onOpenChange: (next) => !isImporting && onOpenChange(next),
    isDirty: result || isImporting ? false : undefined,
  })

  return (
    <Dialog open={open} onOpenChange={(next) => !isImporting && onOpenChange(next)}>
      <DialogContent
        {...guard.dirtyProps}
        onRequestClose={guard.requestClose}
        className="flex h-[calc(100dvh-2rem)] max-w-6xl flex-col overflow-hidden p-0"
      >
        {result ? (
          <ImportResultView
            result={result}
            onClose={() => onOpenChange(false)}
            onGoToAgenda={() => {
              onOpenChange(false)
              navigate('/schedule')
            }}
          />
        ) : (
          <>
            <DialogHeader className="pr-14">
              <DialogTitle>Revisa antes de importar</DialogTitle>
              <DialogDescription>
                Marca lo que quieres importar y corrige el tipo si no encaja. Las citas de taller ocupan hueco en la Agenda;
                el resto se guardan como eventos. Lo que ya está en la agenda no se puede volver a importar, y lo que se
                parece a algo que ya tienes empieza sin marcar.
              </DialogDescription>
              {preview.truncated ? (
                <p className="mt-2 flex items-center gap-1.5 text-sm text-warning">
                  <AlertTriangle className="h-4 w-4" />
                  Hay {preview.total} eventos: se muestran los {preview.rows.length} primeros. Importa estos y repite con el periodo siguiente.
                </p>
              ) : null}
            </DialogHeader>

            <div className="space-y-2 border-b px-4 py-3">
              <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filtrar eventos">
                {filters.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    role="tab"
                    aria-selected={filter === item.value}
                    onClick={() => {
                      setFilter(item.value)
                      setLimit(PAGE_SIZE)
                    }}
                    className={cn(
                      'rounded-full border px-3 py-1 text-sm transition-colors',
                      filter === item.value ? 'border-primary bg-primary text-primary-foreground' : 'bg-background hover:bg-muted',
                    )}
                  >
                    {item.label} <span className="tabular-nums opacity-80">{item.count}</span>
                  </button>
                ))}
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div className="relative sm:max-w-xs sm:flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Buscar por título o matrícula"
                    className="pl-8"
                    aria-label="Buscar"
                  />
                </div>
                {filter !== 'IMPORTED' ? (
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        className="h-4 w-4"
                        checked={allVisibleChecked}
                        disabled={selectableVisible.length === 0}
                        onChange={(event) => setVisibleChecked(event.target.checked)}
                      />
                      Seleccionar todo
                    </label>
                    {checkedVisible.length > 0 ? (
                      <Select
                        aria-label="Cambiar el tipo de los seleccionados"
                        className="w-auto"
                        value=""
                        onChange={(event) => event.target.value && applyToChecked(event.target.value as ImportChoice)}
                      >
                        <option value="">Cambiar {checkedVisible.length} seleccionados a…</option>
                        {IMPORT_CHOICE_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </Select>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto">
              {shownRows.length === 0 ? (
                <p className="p-8 text-center text-sm text-muted-foreground">No hay eventos en esta vista.</p>
              ) : (
                <ul className="divide-y">
                  {shownRows.map((row) => (
                    <ImportRow
                      key={row.key}
                      row={row}
                      state={states[row.key]}
                      timeZone={preview.timeZone}
                      mechanics={mechanics}
                      onChange={(next) => update(row.key, next)}
                    />
                  ))}
                </ul>
              )}
              {visibleRows.length > shownRows.length ? (
                <div className="p-4 text-center">
                  <Button type="button" variant="outline" onClick={() => setLimit((value) => value + PAGE_SIZE)}>
                    Mostrar más ({visibleRows.length - shownRows.length} restantes)
                  </Button>
                </div>
              ) : null}
            </div>

            <DialogFooter className="sm:justify-between">
              <p className="text-sm text-muted-foreground">
                Se crearán <strong className="text-foreground">{counts.checkedAppointments}</strong> citas y{' '}
                <strong className="text-foreground">{counts.checkedEvents}</strong> eventos.
                {error ? <span className="mt-1 block text-destructive">{error}</span> : null}
              </p>
              <div className="flex flex-col-reverse gap-2 sm:flex-row">
                <Button type="button" variant="outline" disabled={isImporting} onClick={() => onOpenChange(false)}>
                  Cancelar
                </Button>
                <Button type="button" disabled={isImporting || toImport === 0} onClick={() => void runImport()}>
                  <CalendarCheck2 className="h-4 w-4" />
                  {isImporting
                    ? 'Importando…'
                    : toImport === 1
                      ? 'Importar 1 seleccionado'
                      : `Importar ${toImport} seleccionados`}
                </Button>
              </div>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

function ImportRow({
  row,
  state,
  timeZone,
  mechanics,
  onChange,
}: {
  row: CalendarImportPreviewRow
  state: ImportRowState
  timeZone: string
  mechanics: Array<{ id: string; name: string }>
  onChange: (next: (state: ImportRowState) => ImportRowState) => void
}) {
  const when = formatWhen(row, timeZone)
  const eventType = choiceEventType(state.choice)
  const selectable = isSelectable(row)
  const unchecked = selectable && !state.checked
  const duplicate = selectable ? row.possibleDuplicateOf : null
  const plateMatchesVehicle =
    row.vehicle && state.plateText.replace(/[\s-]/g, '').toUpperCase() === row.vehicle.plate.replace(/[\s-]/g, '').toUpperCase()

  return (
    <li className={cn('flex gap-3 px-4 py-3', (unchecked || !selectable) && 'bg-muted/40')}>
      <div className="pt-1">
        <input
          type="checkbox"
          className="h-4 w-4"
          checked={selectable && state.checked}
          disabled={!selectable}
          onChange={(event) => onChange((current) => withChecked(row, current, event.target.checked))}
          aria-label={selectable ? `Importar ${row.title}` : `${row.title}: ya en la agenda`}
        />
      </div>

      <div className="grid min-w-0 flex-1 gap-x-4 gap-y-2 md:grid-cols-[9.5rem_minmax(0,1fr)_12rem_15rem] md:items-start">
        <div className="text-sm">
          <p className="font-medium capitalize">{when.day}</p>
          <p className="text-muted-foreground">{when.time}</p>
        </div>

        <div className={cn('min-w-0', (unchecked || !selectable) && 'text-muted-foreground')}>
          <p className="flex items-center gap-1.5 font-medium">
            <span className="truncate">{row.title}</span>
            {row.isRecurring ? <Repeat className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-label="Se repite" /> : null}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {row.calendarName}
            {row.description ? ` · ${row.description}` : ''}
          </p>
          {duplicate ? (
            <p className="mt-0.5 flex items-start gap-1 text-xs text-warning">
              <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />
              <span>
                Posible duplicado de {duplicate.title} ({formatMoment(duplicate.startAt, timeZone)}
                {duplicate.plate ? `, ${duplicate.plate}` : ''})
              </span>
            </p>
          ) : null}
          {selectable && state.checked && row.suggestion.confidence === 'low' ? (
            <p className="mt-0.5 text-xs text-warning">Clasificación dudosa: revísala</p>
          ) : null}
        </div>

        <div>
          {!selectable ? (
            <div className="text-sm">
              <span className="inline-flex items-center gap-1 text-success">
                <CheckCircle2 className="h-4 w-4" /> Ya en la agenda
              </span>
              {row.importedReason === 'MOVED' && row.movedFrom ? (
                <p className="text-xs text-muted-foreground">
                  Cambió la hora · antes: {formatMoment(row.movedFrom, timeZone)}
                </p>
              ) : null}
            </div>
          ) : (
            <Select
              aria-label={`Tipo de ${row.title}`}
              value={state.choice}
              onChange={(event) => onChange((current) => withChoice(current, event.target.value as ImportChoice))}
            >
              {IMPORT_CHOICE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          )}
        </div>

        <div className="text-sm">
          {!selectable || unchecked ? null : state.choice === 'APPOINTMENT' ? (
            <div className="space-y-1">
              <Input
                value={state.plateText}
                onChange={(event) => onChange((current) => ({ ...current, plateText: event.target.value }))}
                placeholder="Matrícula (opcional)"
                aria-label="Matrícula"
                className="font-mono uppercase"
                maxLength={20}
              />
              {plateMatchesVehicle && row.vehicle ? (
                <p className="flex items-center gap-1 text-xs text-success">
                  <Car className="h-3.5 w-3.5" />
                  {row.vehicle.label ?? 'Vehículo'}
                  {row.customer ? ` · ${row.customer.name}` : ''}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {state.plateText.trim() ? 'Vehículo nuevo: se completa al recibirlo' : 'Sin vehículo: añádelo al recibirlo'}
                  {row.customer ? ` · ${row.customer.name}` : row.phone ? ` · tel. ${row.phone}` : ''}
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-1.5">
              {eventType === 'ABSENCE' && mechanics.length > 0 ? (
                <Select
                  aria-label="Mecánico ausente"
                  value={state.userId ?? ''}
                  onChange={(event) => onChange((current) => withMechanic(current, event.target.value || null))}
                >
                  <option value="">¿Quién falta? (nadie del equipo)</option>
                  {mechanics.map((mechanic) => (
                    <option key={mechanic.id} value={mechanic.id}>
                      {mechanic.name}
                    </option>
                  ))}
                </Select>
              ) : null}
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  className="h-4 w-4"
                  checked={state.blocksCapacity}
                  onChange={(event) => onChange((current) => ({ ...current, blocksCapacity: event.target.checked }))}
                />
                {state.userId ? 'Bloquea la agenda de ese mecánico' : 'Bloquea la agenda del taller'}
              </label>
            </div>
          )}
        </div>
      </div>
    </li>
  )
}

function ImportResultView({
  result,
  onClose,
  onGoToAgenda,
}: {
  result: CalendarImportResult
  onClose: () => void
  onGoToAgenda: () => void
}) {
  return (
    <>
      <DialogHeader className="pr-14">
        <DialogTitle className="flex items-center gap-2">
          <CheckCircle2 className="h-5 w-5 text-success" /> Importación terminada
        </DialogTitle>
        <DialogDescription>
          Puedes repetirla cuando quieras para traer lo nuevo: lo ya importado no se duplica.
        </DialogDescription>
      </DialogHeader>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        <dl className="grid gap-3 sm:grid-cols-3">
          {[
            { label: 'Citas de taller', value: result.appointments },
            { label: 'Eventos', value: result.events },
            { label: 'Ya estaban', value: result.skipped },
          ].map((item) => (
            <div key={item.label} className="rounded-control border bg-card p-4">
              <dt className="text-sm text-muted-foreground">{item.label}</dt>
              <dd className="text-2xl font-semibold tabular-nums">{item.value}</dd>
            </div>
          ))}
        </dl>
        {result.errors.length > 0 ? (
          <div className="rounded-control border border-destructive/30 bg-destructive/5 p-4">
            <p className="flex items-center gap-1.5 font-medium text-destructive">
              <AlertTriangle className="h-4 w-4" /> {result.errors.length} no se pudieron importar
            </p>
            <ul className="mt-2 space-y-1 text-sm">
              {result.errors.slice(0, 50).map((item) => (
                <li key={item.key}>
                  <span className="font-medium">{item.title}</span>: {item.message}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cerrar
        </Button>
        <Button type="button" onClick={onGoToAgenda}>
          Ver la Agenda
        </Button>
      </DialogFooter>
    </>
  )
}
