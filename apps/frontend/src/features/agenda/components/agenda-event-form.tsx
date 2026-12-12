import { useMemo } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, TextFormField } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import {
  agendaEventFormDefaults,
  agendaEventFormSchema,
  agendaEventPayload,
  eventTypeBlocksCapacity,
  mapAgendaServerPath,
  toDateInput,
  type AgendaEventFormValues,
} from '@/features/agenda/model/agenda-event-form-schema'
import { AGENDA_LIMITS } from '@/features/agenda/model/limits'
import { AGENDA_EVENT_TYPE_LABELS } from '@/features/agenda/model/labels'
import type {
  AgendaEvent,
  AgendaEventType,
  CreateAgendaEventDto,
  UpdateAgendaEventDto,
} from '@/features/agenda/model/types'
import { useCapacityResources } from '@/features/planning/hooks/use-planning'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { formSubmitHandler } from '@/shared/forms/submit'

/** Ausencias, cierres y otros eventos que no son trabajo de un vehículo. */
export function AgendaEventForm({
  formId,
  mode,
  initialEvent,
  defaultStartLocal,
  defaultEndLocal,
  metadataOnly = false,
  isSubmitting,
  onSubmit,
  onServerError,
  onDelete,
}: {
  formId: string
  mode: 'create' | 'edit'
  initialEvent?: AgendaEvent
  defaultStartLocal?: string
  defaultEndLocal?: string
  metadataOnly?: boolean
  isSubmitting?: boolean
  /** Guarda el evento. Si la promesa falla, el formulario pinta el error en su campo o lo da a `onServerError`. */
  onSubmit: (payload: CreateAgendaEventDto | UpdateAgendaEventDto) => Promise<void>
  /** Banner con el error del servidor que no cae en ningún campo (`undefined` lo limpia). */
  onServerError?: (message?: string) => void
  onDelete?: () => void
}) {
  const resources = useCapacityResources()
  const schema = useMemo(() => agendaEventFormSchema(metadataOnly), [metadataOnly])
  const form = useForm<AgendaEventFormValues>({
    resolver: zodResolver(schema),
    defaultValues: agendaEventFormDefaults({ initialEvent, defaultStartLocal, defaultEndLocal }),
    mode: 'onTouched',
    shouldFocusError: false,
  })
  const [eventType, scope, allDay, blocksCapacity] = useWatch({
    control: form.control,
    name: ['eventType', 'scope', 'allDay', 'blocksCapacity'],
  })

  function changeType(next: AgendaEventType) {
    form.setValue('eventType', next, { shouldDirty: true })
    if (mode === 'create') form.setValue('blocksCapacity', eventTypeBlocksCapacity(next), { shouldDirty: true })
    if (next === 'CLOSURE') form.setValue('scope', 'shop', { shouldDirty: true })
    const title = form.getValues('title')
    if (!title.trim() || Object.values(AGENDA_EVENT_TYPE_LABELS).includes(title)) {
      form.setValue('title', next === 'OTHER' ? '' : AGENDA_EVENT_TYPE_LABELS[next], { shouldDirty: true })
    }
  }

  /** Con el rango ya tocado, cambiar el inicio revalida el final (depende de él). */
  function revalidateEnd() {
    // `getFieldState` sin estado lee el valor vivo: `formState.touchedFields` es una copia de React y llega vacía aquí.
    const end = form.getFieldState('endLocal')
    if (form.formState.isSubmitted || end.isTouched || end.error) void form.trigger('endLocal')
  }

  const submit = formSubmitHandler(form, async (values) => {
    onServerError?.(undefined)
    try {
      await onSubmit(agendaEventPayload(values, metadataOnly))
    } catch (error) {
      onServerError?.(applyServerErrors(form, error, (path) => mapAgendaServerPath(path, metadataOnly)))
      void focusFirstError(document.getElementById(formId))
    }
  })

  return (
    <Form {...form}>
      <form id={formId} noValidate className="space-y-4" onSubmit={submit}>
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField
            name="eventType"
            render={({ field }) => (
              <FormItem className="space-y-1.5">
                <FormLabel>Tipo</FormLabel>
                <FormControl>
                  <Select {...field} onChange={(event) => changeType(event.target.value as AgendaEventType)}>
                    {(Object.keys(AGENDA_EVENT_TYPE_LABELS) as AgendaEventType[])
                      .filter((type) => type !== 'WORK')
                      .map((type) => (
                        <option key={type} value={type}>
                          {AGENDA_EVENT_TYPE_LABELS[type]}
                        </option>
                      ))}
                  </Select>
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            name="scope"
            render={({ field }) => (
              <FormItem className="space-y-1.5">
                <FormLabel>¿A quién afecta?</FormLabel>
                <FormControl>
                  <Select {...field} disabled={eventType === 'CLOSURE'}>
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
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        {!metadataOnly ? (
          <>
            <TextFormField
              name="title"
              label="Título"
              required
              max={AGENDA_LIMITS.title}
              placeholder="Vacaciones de Juan, revisión médica, festivo local…"
              className="space-y-1.5"
            />

            <FormField
              name="allDay"
              render={({ field }) => (
                <FormItem>
                  <label className="flex items-center justify-between gap-3">
                    <span className="text-sm">Todo el día</span>
                    <FormControl>
                      <Switch checked={field.value} onCheckedChange={field.onChange} />
                    </FormControl>
                  </label>
                </FormItem>
              )}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField
                name="startLocal"
                render={({ field }) => (
                  <FormItem className="space-y-1.5">
                    <FormLabel required>{allDay ? 'Desde el día' : 'Empieza'}</FormLabel>
                    <FormControl>
                      <Input
                        name={field.name}
                        ref={field.ref}
                        type={allDay ? 'date' : 'datetime-local'}
                        value={allDay ? toDateInput(field.value) : field.value}
                        onChange={(event) => {
                          field.onChange(allDay && event.target.value ? `${event.target.value}T00:00` : event.target.value)
                          revalidateEnd()
                        }}
                        onBlur={field.onBlur}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                name="endLocal"
                render={({ field }) => (
                  <FormItem className="space-y-1.5">
                    <FormLabel required>{allDay ? 'Hasta el día (incluido)' : 'Termina'}</FormLabel>
                    <FormControl>
                      <Input
                        name={field.name}
                        ref={field.ref}
                        type={allDay ? 'date' : 'datetime-local'}
                        value={allDay ? toDateInput(field.value) : field.value}
                        onChange={(event) =>
                          field.onChange(allDay && event.target.value ? `${event.target.value}T00:00` : event.target.value)
                        }
                        onBlur={field.onBlur}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
          </>
        ) : null}

        <FormField
          name="blocksCapacity"
          render={({ field }) => (
            <FormItem>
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
                <FormControl>
                  <Switch checked={blocksCapacity} onCheckedChange={field.onChange} />
                </FormControl>
              </label>
              <FormMessage />
            </FormItem>
          )}
        />

        {!metadataOnly ? (
          <TextFormField name="notes" label="Notas" multiline rows={3} max={AGENDA_LIMITS.notes} className="space-y-1.5" />
        ) : null}

        {mode === 'edit' && onDelete && !metadataOnly ? (
          <Button type="button" variant="ghost" className="text-destructive" disabled={isSubmitting} onClick={onDelete}>
            Eliminar evento
          </Button>
        ) : null}
      </form>
    </Form>
  )
}
