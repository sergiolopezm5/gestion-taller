import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { Select } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { BaysManager } from '@/features/planning/components/bays-manager'
import { WeeklyScheduleEditor } from '@/features/planning/components/weekly-schedule-editor'
import { invalidatePlanning, useCapacityResources } from '@/features/planning/hooks/use-planning'
import { AGENDA_MODE_OPTIONS } from '@/features/planning/model/labels'
import type { BreakPolicy } from '@/features/planning/model/types'
import { scheduleDayFieldPaths, weeklyScheduleEditorErrors } from '@/features/planning/model/weekly-schedule-schema'
import { getSettingsRequest, updateSettingsRequest } from '@/features/settings/api/settings-api'
import { useUnsavedChangesGuard } from '@/features/settings/hooks/use-unsaved-changes-guard'
import {
  agendaSettingsFormSchema,
  agendaSettingsFormValues,
  agendaSettingsPayload,
  type AgendaSettingsFormValues,
} from '@/features/settings/model/agenda-settings-form-schema'
import type { TenantSettings } from '@/features/settings/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { applyServerErrors, type ServerFieldMap } from '@/shared/forms/server-errors'
import { formSubmitHandler } from '@/shared/forms/submit'
import { NumberFormField } from '@/shared/ui/number-form-field'
import { ErrorState, LoadingState } from '@/shared/ui/states'
import { cn } from '@/lib/utils'

const BREAK_POLICY_OPTIONS: Array<{ value: BreakPolicy; title: string; text: string }> = [
  {
    value: 'MOVE_TO_NEXT_SPAN',
    title: 'Llevarlo al siguiente tramo donde quepa entero',
    text: 'Un trabajo de 2 h no empieza a las 13:00 si a las 14:00 se para a comer: se coloca en el siguiente hueco donde quepa sin cortes. Solo los trabajos más largos que un tramo continúan tras el descanso.',
  },
  {
    value: 'SPLIT_ACROSS_BREAK',
    title: 'Partirlo alrededor del descanso',
    text: 'Se aprovecha cada minuto: el mismo trabajo de 2 h puede ir de 13:00 a 14:00 y seguir de 16:00 a 17:00 (se ve como dos bloques enlazados).',
  },
]

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-surface border bg-card p-4 shadow-card md:p-5">
      <header className="space-y-1">
        <h3 className="text-base font-semibold">{title}</h3>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </header>
      {children}
    </section>
  )
}

const FORM_ID = 'agenda-settings-form'

/** El servidor llama `weeklySchedule.<día>.<tramo>.<campo>` igual que el formulario (el editor no se registra por tramo). */
const SERVER_FIELD_MAP: ServerFieldMap = (path) => (path.startsWith('weeklySchedule.') ? path : undefined)

const SLOT_MINUTES_OPTIONS = [10, 15, 20, 30, 60]
const HIDE_CLOSED_DAYS_OPTIONS = [0, 1, 3, 7, 14, 30]
const TIME_ZONE_OPTIONS = ['Europe/Madrid', 'Atlantic/Canary', 'Europe/Lisbon', 'Europe/London', 'Europe/Paris', 'America/Mexico_City']

function PlanningForm({ settings }: { settings: TenantSettings }) {
  const [serverMessage, setServerMessage] = useState<string>()
  const resources = useCapacityResources()
  const form = useForm<AgendaSettingsFormValues>({
    resolver: zodResolver(agendaSettingsFormSchema),
    defaultValues: agendaSettingsFormValues(settings),
    mode: 'onTouched',
    shouldFocusError: false,
  })
  const mutation = useMutation({
    mutationFn: updateSettingsRequest,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.settings })
      await invalidatePlanning()
    },
  })

  useEffect(() => {
    // Una recarga de los ajustes no pisa lo que se está escribiendo.
    form.reset(agendaSettingsFormValues(settings), { keepDirtyValues: true })
  }, [settings, form])

  const { isDirty, errors } = form.formState
  useUnsavedChangesGuard(isDirty)

  const agendaMode = useWatch({ control: form.control, name: 'agendaMode' })
  const breakPolicy = useWatch({ control: form.control, name: 'breakPolicy' })
  const usesMechanics = agendaMode === 'MECHANICS' || agendaMode === 'MIXED'
  const usesBays = agendaMode === 'BAYS' || agendaMode === 'MIXED'
  const mechanicsCount = resources.data?.mechanics.length ?? 0

  const setAgendaMode = (value: AgendaSettingsFormValues['agendaMode']) =>
    form.setValue('agendaMode', value, { shouldDirty: true })
  const setBreakPolicy = (value: BreakPolicy) => form.setValue('breakPolicy', value, { shouldDirty: true })

  const onValid = async (values: AgendaSettingsFormValues) => {
    if (mutation.isPending) return
    setServerMessage(undefined)
    try {
      await mutation.mutateAsync(agendaSettingsPayload(values))
      form.reset(values)
    } catch (error) {
      setServerMessage(applyServerErrors(form, error, SERVER_FIELD_MAP))
      void focusFirstError(document.getElementById(FORM_ID))
    }
  }

  return (
    <Form {...form}>
      <form id={FORM_ID} noValidate className="space-y-4" onSubmit={formSubmitHandler(form, onValid)}>
        <header className="space-y-1">
          <h2 className="text-lg font-semibold">Planificación y capacidad</h2>
          <p className="text-sm text-muted-foreground">
            Define cuánto trabajo cabe en el taller. La agenda lo usa para proponer huecos y avisar cuando un día está lleno.
          </p>
        </header>

        <Section title="¿Cómo se calcula la capacidad?">
          <div className="grid gap-2 md:grid-cols-2">
            {AGENDA_MODE_OPTIONS.map((option) => {
              const selected = agendaMode === option.value
              return (
                <label
                  key={option.value}
                  className={cn(
                    'flex cursor-pointer gap-3 rounded-control border p-3 transition-colors',
                    selected ? 'border-primary bg-primary/5 ring-1 ring-primary/30' : 'hover:bg-muted/50',
                  )}
                >
                  <input
                    type="radio"
                    name="agendaMode"
                    className="mt-1 accent-[hsl(var(--primary))]"
                    checked={selected}
                    onChange={() => setAgendaMode(option.value)}
                  />
                  <span>
                    <span className="block text-sm font-medium">{option.title}</span>
                    <span className="block text-xs text-muted-foreground">{option.description}</span>
                  </span>
                </label>
              )
            })}
          </div>
          {usesMechanics && resources.data && mechanicsCount === 0 ? (
            <p className="rounded-control border border-warning/30 bg-warning/10 p-2 text-sm text-warning">
              No hay mecánicos planificables: hasta que marques alguno en{' '}
              <Link to="/settings/users" className="underline">Usuarios</Link> se usará la capacidad global.
            </p>
          ) : null}
          {usesMechanics && mechanicsCount > 0 ? (
            <p className="text-sm text-muted-foreground">
              Mecánicos planificables: {resources.data?.mechanics.map((m) => m.name).join(', ')}. Su horario, color y rendimiento se
              ajustan en <Link to="/settings/users" className="text-primary underline">Usuarios</Link>.
            </p>
          ) : null}
        </Section>

        <Section title="Horario del taller" description="Puedes poner varios tramos por día (p. ej. jornada partida). Los días sin tramos están cerrados.">
          <Controller
            control={form.control}
            name="weeklySchedule"
            render={({ field }) => (
              <WeeklyScheduleEditor
                value={field.value}
                onChange={field.onChange}
                errors={weeklyScheduleEditorErrors(errors.weeklySchedule)}
                onDayBlur={(day) => void form.trigger(scheduleDayFieldPaths(form.getValues('weeklySchedule'), day) as never)}
              />
            )}
          />
        </Section>

        <Section title="Ajustes de la agenda">
          <div className="grid gap-4 md:grid-cols-2">
            {agendaMode === 'CAPACITY' ? (
              <NumberFormField
                name="parallelCapacity"
                label="Trabajos a la vez"
                description="Cuántos vehículos se pueden atender en paralelo (puestos o mecánicos)."
                min={1}
                max={50}
                step="1"
                integer
              />
            ) : null}
            <FormField
              name="slotMinutes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Precisión de la agenda</FormLabel>
                  <FormControl>
                    <Select {...field} onChange={(event) => field.onChange(Number(event.target.value))}>
                      {SLOT_MINUTES_OPTIONS.map((value) => (
                        <option key={value} value={value}>
                          Cada {value} minutos
                        </option>
                      ))}
                    </Select>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              name="boardHideClosedAfterDays"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Entregadas y canceladas en el tablero</FormLabel>
                  <FormControl>
                    <Select {...field} onChange={(event) => field.onChange(Number(event.target.value))}>
                      {HIDE_CLOSED_DAYS_OPTIONS.map((value) => (
                        <option key={value} value={value}>
                          {value === 0 ? 'Ocultar enseguida' : `Visibles ${value} ${value === 1 ? 'día' : 'días'}`}
                        </option>
                      ))}
                    </Select>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              name="timeZone"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Zona horaria</FormLabel>
                  <FormControl>
                    <Select {...field}>
                      {TIME_ZONE_OPTIONS.map((tz) => (
                        <option key={tz} value={tz}>
                          {tz}
                        </option>
                      ))}
                    </Select>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
          <FormField
            name="autoPlanEnabled"
            render={({ field }) => (
              <label className="flex items-start justify-between gap-4 rounded-control border p-3">
                <span>
                  <span className="block text-sm font-medium">Organizar automáticamente</span>
                  <span className="block text-xs text-muted-foreground">
                    Cuando una orden queda lista para continuar (p. ej. al recibir las piezas), su trabajo pendiente se coloca solo en el
                    primer hueco libre. Siempre puedes moverlo después.
                  </span>
                </span>
                <Switch checked={field.value} onCheckedChange={field.onChange} />
              </label>
            )}
          />
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Si un trabajo no cabe entero antes del descanso</legend>
            <p className="text-xs text-muted-foreground">
              Se aplica al colocar automáticamente y a los huecos que propone la agenda del día. A mano siempre puedes ponerlo donde quieras.
            </p>
            <div className="grid gap-2 md:grid-cols-2" role="radiogroup" aria-label="Política del descanso">
              {BREAK_POLICY_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={breakPolicy === option.value}
                  onClick={() => setBreakPolicy(option.value)}
                  className={cn(
                    'rounded-control border bg-background p-3 text-left transition-colors',
                    breakPolicy === option.value ? 'border-primary ring-1 ring-primary' : 'hover:bg-muted',
                  )}
                >
                  <span className="block text-sm font-medium">{option.title}</span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">{option.text}</span>
                </button>
              ))}
            </div>
          </fieldset>
        </Section>

        {usesBays ? (
          <Section title="Elevadores y puestos" description="Los trabajos marcados como “necesita elevador” reservan uno libre.">
            <BaysManager />
          </Section>
        ) : null}

        <div className="sticky bottom-0 flex items-center justify-end gap-3 border-t bg-background/95 py-3 backdrop-blur">
          {serverMessage ? (
            <p role="alert" className="text-sm text-destructive">
              {serverMessage}
            </p>
          ) : null}
          {mutation.isSuccess && !isDirty && !mutation.isPending ? <p className="text-sm text-success">Guardado</p> : null}
          <Button type="submit" disabled={mutation.isPending}>
            {mutation.isPending ? 'Guardando…' : 'Guardar cambios'}
          </Button>
        </div>
      </form>
    </Form>
  )
}

export function SettingsAgendaPage() {
  const settingsQuery = useQuery({ queryKey: queryKeys.settings, queryFn: getSettingsRequest })
  if (settingsQuery.isLoading) return <LoadingState label="Cargando ajustes…" />
  if (settingsQuery.error) return <ErrorState message={getErrorMessage(settingsQuery.error)} />
  if (!settingsQuery.data) return null
  return <PlanningForm settings={settingsQuery.data} />
}
