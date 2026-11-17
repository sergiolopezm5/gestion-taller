import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { AGENDA_EVENT_TYPE_LABELS } from '@/features/agenda/model/labels'
import type {
  AgendaEvent,
  AgendaEventType,
  CreateAgendaEventDto,
  UpdateAgendaEventDto,
} from '@/features/agenda/model/types'
import { useCapacityResources } from '@/features/planning/hooks/use-planning'
import { toDateTimeLocalValue } from '@/shared/lib/date-time'

const TYPES_THAT_BLOCK: AgendaEventType[] = ['ABSENCE', 'CLOSURE', 'MEDICAL', 'COURSE']

function toDateInput(value: string) {
  return value ? value.slice(0, 10) : ''
}

/** Ausencias, cierres y otros eventos que no son trabajo de un vehículo. */
export function AgendaEventForm({
  formId,
  mode,
  initialEvent,
  defaultStartLocal,
  defaultEndLocal,
  metadataOnly,
  isSubmitting,
  onSubmit,
  onDelete,
}: {
  formId: string
  mode: 'create' | 'edit'
  initialEvent?: AgendaEvent
  defaultStartLocal?: string
  defaultEndLocal?: string
  metadataOnly?: boolean
  isSubmitting?: boolean
  onSubmit: (payload: CreateAgendaEventDto | UpdateAgendaEventDto) => void
  onDelete?: () => void
}) {
  const resources = useCapacityResources()
  const initialScope = initialEvent?.userId ? `user:${initialEvent.userId}` : initialEvent?.bayId ? `bay:${initialEvent.bayId}` : 'shop'
  const [title, setTitle] = useState(initialEvent?.title ?? '')
  const [notes, setNotes] = useState(initialEvent?.notes ?? '')
  const [eventType, setEventType] = useState<AgendaEventType>(initialEvent?.eventType ?? 'ABSENCE')
  const [scope, setScope] = useState(initialScope)
  const [allDay, setAllDay] = useState(initialEvent?.allDay ?? false)
  const [startLocal, setStartLocal] = useState(initialEvent ? toDateTimeLocalValue(initialEvent.startAt) : defaultStartLocal ?? '')
  const [endLocal, setEndLocal] = useState(initialEvent ? toDateTimeLocalValue(initialEvent.endAt) : defaultEndLocal ?? '')
  const [blocksCapacity, setBlocksCapacity] = useState(initialEvent?.blocksCapacity ?? true)
  const [submitted, setSubmitted] = useState(false)

  const startDate = allDay ? toDateInput(startLocal) : startLocal
  const endDate = allDay ? toDateInput(endLocal || startLocal) : endLocal
  const invalidTitle = !metadataOnly && !title.trim()
  const invalidRange =
    !metadataOnly &&
    (!startDate || !endDate || (allDay ? endDate < startDate : new Date(startDate).getTime() >= new Date(endDate).getTime()))

  function changeType(next: AgendaEventType) {
    setEventType(next)
    if (mode === 'create') setBlocksCapacity(TYPES_THAT_BLOCK.includes(next))
    if (next === 'CLOSURE') setScope('shop')
    if (!title.trim() || Object.values(AGENDA_EVENT_TYPE_LABELS).includes(title)) {
      setTitle(next === 'OTHER' ? '' : AGENDA_EVENT_TYPE_LABELS[next])
    }
  }

  return (
    <form
      id={formId}
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault()
        setSubmitted(true)
        if (invalidTitle || invalidRange) return
        const userId = scope.startsWith('user:') ? scope.slice(5) : null
        const bayId = scope.startsWith('bay:') ? scope.slice(4) : null
        if (metadataOnly) {
          onSubmit({ eventType, blocksCapacity, userId })
          return
        }
        const startAt = allDay ? new Date(`${startDate}T00:00:00`) : new Date(startDate)
        const endAt = allDay
          ? new Date(new Date(`${endDate}T00:00:00`).getTime() + 24 * 60 * 60 * 1000)
          : new Date(endDate)
        onSubmit({
          title: title.trim(),
          notes: notes.trim() || null,
          startAt: startAt.toISOString(),
          endAt: endAt.toISOString(),
          allDay,
          eventType,
          blocksCapacity,
          userId,
          bayId,
        })
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={`${formId}-type`}>Tipo</Label>
          <Select id={`${formId}-type`} value={eventType} onChange={(event) => changeType(event.target.value as AgendaEventType)}>
            {(Object.keys(AGENDA_EVENT_TYPE_LABELS) as AgendaEventType[])
              .filter((type) => type !== 'WORK')
              .map((type) => (
                <option key={type} value={type}>
                  {AGENDA_EVENT_TYPE_LABELS[type]}
                </option>
              ))}
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${formId}-scope`}>¿A quién afecta?</Label>
          <Select id={`${formId}-scope`} value={scope} disabled={eventType === 'CLOSURE'} onChange={(event) => setScope(event.target.value)}>
            <option value="shop">Todo el taller</option>
            {resources.data?.mechanics.length ? (
              <optgroup label="Mecánicos">
                {resources.data.mechanics.map((mechanic) => (
                  <option key={mechanic.id} value={`user:${mechanic.id}`}>
                    {mechanic.name}
                  </option>
                ))}
              </optgroup>
            ) : null}
            {!metadataOnly && resources.data?.bays.length ? (
              <optgroup label="Elevadores y puestos">
                {resources.data.bays.map((bay) => (
                  <option key={bay.id} value={`bay:${bay.id}`}>
                    {bay.name}
                  </option>
                ))}
              </optgroup>
            ) : null}
          </Select>
        </div>
      </div>

      {!metadataOnly ? (
        <>
          <div className="space-y-1.5">
            <Label htmlFor={`${formId}-title`}>Título</Label>
            <Input
              id={`${formId}-title`}
              value={title}
              maxLength={200}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Vacaciones de Juan, revisión médica, festivo local…"
              aria-invalid={submitted && invalidTitle}
            />
            {submitted && invalidTitle ? <p className="text-xs text-destructive">El título es obligatorio.</p> : null}
          </div>

          <label className="flex items-center justify-between gap-3">
            <span className="text-sm">Todo el día</span>
            <Switch checked={allDay} onCheckedChange={setAllDay} />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={`${formId}-start`}>{allDay ? 'Desde el día' : 'Empieza'}</Label>
              <Input
                id={`${formId}-start`}
                type={allDay ? 'date' : 'datetime-local'}
                value={allDay ? toDateInput(startLocal) : startLocal}
                onChange={(event) => setStartLocal(allDay ? `${event.target.value}T00:00` : event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${formId}-end`}>{allDay ? 'Hasta el día (incluido)' : 'Termina'}</Label>
              <Input
                id={`${formId}-end`}
                type={allDay ? 'date' : 'datetime-local'}
                value={allDay ? toDateInput(endLocal) : endLocal}
                onChange={(event) => setEndLocal(allDay ? `${event.target.value}T00:00` : event.target.value)}
              />
            </div>
          </div>
          {submitted && invalidRange ? (
            <p className="text-xs text-destructive">Revisa las fechas: el final debe ser posterior al inicio.</p>
          ) : null}
        </>
      ) : null}

      <label className="flex items-start justify-between gap-3 rounded-control border p-3">
        <span>
          <span className="block text-sm font-medium">Resta capacidad</span>
          <span className="block text-xs text-muted-foreground">
            {scope === 'shop'
              ? eventType === 'CLOSURE'
                ? 'El taller está cerrado: no se proponen huecos en ese tiempo.'
                : 'Ocupa un puesto del taller durante ese tiempo.'
              : 'Ese mecánico o elevador no está disponible durante ese tiempo.'}
          </span>
        </span>
        <Switch checked={blocksCapacity} onCheckedChange={setBlocksCapacity} />
      </label>

      {!metadataOnly ? (
        <div className="space-y-1.5">
          <Label htmlFor={`${formId}-notes`}>Notas</Label>
          <Textarea id={`${formId}-notes`} value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} />
        </div>
      ) : null}

      {mode === 'edit' && onDelete && !metadataOnly ? (
        <Button type="button" variant="ghost" className="text-destructive" disabled={isSubmitting} onClick={onDelete}>
          Eliminar evento
        </Button>
      ) : null}
    </form>
  )
}
