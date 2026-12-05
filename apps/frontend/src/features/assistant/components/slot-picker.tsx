import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { ChoiceList } from '@/features/assistant/components/choice-list'
import {
  formatZonedWhen,
  hasOptions,
  isoToZoned,
  OTHER_TIME_STEP_MINUTES,
  readSlot,
  readSlotSource,
  scheduledDatePatch,
  selectedOptionId,
  slotPatch,
  slotSourceText,
  startAtPatch,
  validateOtherDay,
  validateOtherTime,
} from '@/features/assistant/lib/appointment-edits'
import type { DraftAction, PatchHandler } from '@/features/assistant/model/types'
import { useCapacityResources } from '@/features/planning/hooks/use-planning'
import { formatDayOnly } from '@/shared/lib/date-time'

/**
 * Hueco de una cita (crear y mover): hasta 3 opciones con la propuesta marcada (`CHOICE`), sin
 * marcar si hay que elegir (`MULTIPLE`), o solo el motivo si no hay ninguna (`MISSING`); y «Otra hora»
 * con día y hora, o solo día con «Sin hora». Un 400 de «Otra hora» (fuera de horario, día cerrado…) se pinta junto a los campos.
 */
export function SlotPicker({
  action,
  disabled,
  onPatch,
}: {
  action: DraftAction
  disabled?: boolean
  onPatch: PatchHandler
}) {
  const resources = useCapacityResources()
  const timeZone = resources.data?.timeZone
  const doubt = action.doubts.find((item) => item.field === 'slot') ?? null
  const slot = readSlot(action)
  const options = doubt?.options ?? []
  const selected = slot && options.some((option) => option.id === slot.id) ? slot.id : selectedOptionId(doubt)
  const source = slotSourceText(readSlotSource(action), Boolean(slot?.scheduledDate))
  const [otherOpen, setOtherOpen] = useState(false)
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  const [dayOnly, setDayOnly] = useState(false)
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Día y hora de «Otra hora» siguen al hueco resuelto (y a la zona, cuando llega), salvo mientras se editan.
  const syncKey = `${slot?.startAt ?? slot?.scheduledDate ?? ''}|${timeZone ?? ''}`
  const [seenKey, setSeenKey] = useState('')
  if (syncKey !== seenKey) {
    setSeenKey(syncKey)
    if (!editing && slot?.scheduledDate) {
      // Hueco sin hora: el día viene del propio hueco y la casilla «Sin hora» queda marcada.
      setDate(slot.scheduledDate)
      setDayOnly(true)
    } else if (!editing && slot?.startAt && timeZone) {
      const zoned = isoToZoned(slot.startAt, timeZone)
      setDate(zoned?.date ?? '')
      setTime(zoned?.time ?? '')
      setDayOnly(false)
    }
  }
  const id = `${action.key}-slot`

  function send(patch: ReturnType<typeof slotPatch>) {
    if (!patch) return
    setError(null)
    onPatch(action.key, patch)
  }

  function applyOther() {
    if (!timeZone) return
    if (dayOnly) {
      const day = validateOtherDay(date, timeZone)
      if (!day.ok) {
        setError(day.error)
        return
      }
      setError(null)
      setEditing(false)
      const patch = scheduledDatePatch(action, day.value)
      // El backend puede rechazar el día (cerrado, pasado, mecánico ausente): se ve aquí.
      if (patch) onPatch(action.key, patch, setError)
      return
    }
    const result = validateOtherTime(date, time, timeZone)
    if (!result.ok) {
      setError(result.error)
      return
    }
    setError(null)
    setEditing(false)
    // El backend puede rechazar la hora (fuera de horario, día cerrado, cruza de día): se ve aquí.
    onPatch(action.key, startAtPatch(result.value), setError)
  }

  return (
    <div className="space-y-2">
      <p className="text-xs font-medium text-muted-foreground">Cuándo</p>
      {slot ? (
        <p className="text-sm font-medium">
          {slot.label || (slot.scheduledDate ? formatDayOnly(slot.scheduledDate) : formatZonedWhen(slot.startAt, timeZone, true))}
          {source ? <span className="font-normal text-muted-foreground"> · {source}</span> : null}
        </p>
      ) : null}
      {doubt?.message ? <p className="text-sm text-muted-foreground">{doubt.message}</p> : null}
      {hasOptions(doubt) ? (
        <ChoiceList
          legend="Huecos disponibles"
          options={options}
          selectedId={selected}
          disabled={disabled}
          onSelect={(slotId) => send(slotPatch(action, slotId))}
        />
      ) : null}
      {!slot && !hasOptions(doubt) && !doubt?.message ? (
        <p className="text-sm text-muted-foreground">Elige un día y una hora para la cita.</p>
      ) : null}

      <Button
        type="button"
        variant="link"
        className="h-auto min-h-11 p-0 text-sm lg:min-h-0"
        aria-expanded={otherOpen}
        disabled={disabled}
        onClick={() => {
          setOtherOpen((open) => !open)
          setEditing(false)
        }}
      >
        {otherOpen ? 'Cerrar «Otra hora»' : 'Otra hora'}
      </Button>
      {otherOpen ? (
        <div className="space-y-2 rounded-control border bg-muted/30 p-2">
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label htmlFor={`${id}-date`} className="text-xs text-muted-foreground">
                Día
              </Label>
              <Input
                id={`${id}-date`}
                type="date"
                value={date}
                disabled={disabled}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${id}-error` : undefined}
                onChange={(event) => {
                  setEditing(true)
                  setDate(event.target.value)
                }}
              />
            </div>
            {dayOnly ? null : (
              <div className="space-y-1">
                <Label htmlFor={`${id}-time`} className="text-xs text-muted-foreground">
                  Hora
                </Label>
                <Input
                  id={`${id}-time`}
                  type="time"
                  step={OTHER_TIME_STEP_MINUTES * 60}
                  value={time}
                  disabled={disabled}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? `${id}-error` : undefined}
                  onChange={(event) => {
                    setEditing(true)
                    setTime(event.target.value)
                  }}
                />
              </div>
            )}
          </div>
          <label className="flex min-h-11 items-center gap-2 text-sm text-muted-foreground lg:min-h-0">
            <Switch
              checked={dayOnly}
              disabled={disabled}
              onCheckedChange={(next) => {
                setEditing(true)
                setError(null)
                setDayOnly(next)
              }}
              aria-label="La cita no tiene hora"
            />
            Sin hora
          </label>
          {error ? (
            <p id={`${id}-error`} className="text-xs text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          {resources.isError ? (
            <p className="text-xs text-destructive" role="alert">
              No se pudo cargar el horario del taller.
            </p>
          ) : null}
          <Button type="button" className="min-h-11 w-full lg:min-h-0 lg:w-auto" disabled={disabled || !timeZone} onClick={applyOther}>
            {dayOnly ? 'Usar este día' : 'Usar esta hora'}
          </Button>
        </div>
      ) : null}
    </div>
  )
}
