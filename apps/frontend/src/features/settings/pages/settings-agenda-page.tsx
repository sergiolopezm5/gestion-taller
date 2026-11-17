import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { BaysManager } from '@/features/planning/components/bays-manager'
import { WeeklyScheduleEditor } from '@/features/planning/components/weekly-schedule-editor'
import { normalizeWeeklySchedule, validateWeeklySchedule } from '@/features/planning/lib/weekly-schedule'
import { invalidatePlanning, useCapacityResources } from '@/features/planning/hooks/use-planning'
import { AGENDA_MODE_OPTIONS } from '@/features/planning/model/labels'
import type { AgendaMode, BreakPolicy, WeeklySchedule } from '@/features/planning/model/types'
import { getSettingsRequest, updateSettingsRequest } from '@/features/settings/api/settings-api'
import type { TenantSettings, UpdatePlanningSettingsDto } from '@/features/settings/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { ErrorState, LoadingState } from '@/shared/ui/states'
import { cn } from '@/lib/utils'

type FormState = {
  agendaMode: AgendaMode
  weeklySchedule: WeeklySchedule
  parallelCapacity: number
  slotMinutes: number
  autoPlanEnabled: boolean
  breakPolicy: BreakPolicy
  boardHideClosedAfterDays: number
  timeZone: string
}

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

function toForm(settings: TenantSettings): FormState {
  const fallback: WeeklySchedule = Object.fromEntries(
    ['1', '2', '3', '4', '5', '6', '7'].map((key) => [
      key,
      Number(key) <= 5 ? [{ start: settings.workdayStartTime, end: settings.workdayEndTime }] : [],
    ]),
  )
  return {
    agendaMode: settings.agendaMode,
    weeklySchedule: normalizeWeeklySchedule(settings.weeklySchedule, fallback),
    parallelCapacity: settings.parallelCapacity ?? 2,
    slotMinutes: settings.slotMinutes,
    autoPlanEnabled: settings.autoPlanEnabled ?? true,
    breakPolicy: settings.breakPolicy ?? 'MOVE_TO_NEXT_SPAN',
    boardHideClosedAfterDays: settings.boardHideClosedAfterDays ?? 3,
    timeZone: settings.timeZone ?? 'Europe/Madrid',
  }
}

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

function PlanningForm({ settings }: { settings: TenantSettings }) {
  const [form, setForm] = useState<FormState>(() => toForm(settings))
  const [saved, setSaved] = useState(false)
  const resources = useCapacityResources()
  const mutation = useMutation({
    mutationFn: (payload: UpdatePlanningSettingsDto) => updateSettingsRequest(payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.settings })
      await invalidatePlanning()
      setSaved(true)
    },
  })
  const scheduleError = useMemo(() => validateWeeklySchedule(form.weeklySchedule), [form.weeklySchedule])
  const update = (patch: Partial<FormState>) => {
    setSaved(false)
    setForm((current) => ({ ...current, ...patch }))
  }
  const usesMechanics = form.agendaMode === 'MECHANICS' || form.agendaMode === 'MIXED'
  const usesBays = form.agendaMode === 'BAYS' || form.agendaMode === 'MIXED'
  const mechanicsCount = resources.data?.mechanics.length ?? 0

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (scheduleError) return
        mutation.mutate(form)
      }}
    >
      <header className="space-y-1">
        <h2 className="text-lg font-semibold">Planificación y capacidad</h2>
        <p className="text-sm text-muted-foreground">
          Define cuánto trabajo cabe en el taller. La agenda lo usa para proponer huecos y avisar cuando un día está lleno.
        </p>
      </header>

      <Section title="¿Cómo se calcula la capacidad?">
        <div className="grid gap-2 md:grid-cols-2">
          {AGENDA_MODE_OPTIONS.map((option) => {
            const selected = form.agendaMode === option.value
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
                  onChange={() => update({ agendaMode: option.value })}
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
        <WeeklyScheduleEditor value={form.weeklySchedule} onChange={(weeklySchedule) => update({ weeklySchedule })} />
        {scheduleError ? <p className="text-sm text-destructive" role="alert">{scheduleError}</p> : null}
      </Section>

      <Section title="Ajustes de la agenda">
        <div className="grid gap-4 md:grid-cols-2">
          {form.agendaMode === 'CAPACITY' ? (
            <div className="space-y-1.5">
              <Label htmlFor="parallelCapacity">Trabajos a la vez</Label>
              <Input
                id="parallelCapacity"
                type="number"
                min={1}
                max={50}
                value={form.parallelCapacity}
                onChange={(event) => update({ parallelCapacity: Math.max(1, Number(event.target.value) || 1) })}
              />
              <p className="text-xs text-muted-foreground">Cuántos vehículos se pueden atender en paralelo (puestos o mecánicos).</p>
            </div>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="slotMinutes">Precisión de la agenda</Label>
            <Select id="slotMinutes" value={form.slotMinutes} onChange={(event) => update({ slotMinutes: Number(event.target.value) })}>
              {[10, 15, 20, 30, 60].map((value) => (
                <option key={value} value={value}>
                  Cada {value} minutos
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="boardHideClosedAfterDays">Entregadas y canceladas en el tablero</Label>
            <Select
              id="boardHideClosedAfterDays"
              value={form.boardHideClosedAfterDays}
              onChange={(event) => update({ boardHideClosedAfterDays: Number(event.target.value) })}
            >
              {[0, 1, 3, 7, 14, 30].map((value) => (
                <option key={value} value={value}>
                  {value === 0 ? 'Ocultar enseguida' : `Visibles ${value} ${value === 1 ? 'día' : 'días'}`}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="timeZone">Zona horaria</Label>
            <Select id="timeZone" value={form.timeZone} onChange={(event) => update({ timeZone: event.target.value })}>
              {['Europe/Madrid', 'Atlantic/Canary', 'Europe/Lisbon', 'Europe/London', 'Europe/Paris', 'America/Mexico_City'].map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <label className="flex items-start justify-between gap-4 rounded-control border p-3">
          <span>
            <span className="block text-sm font-medium">Organizar automáticamente</span>
            <span className="block text-xs text-muted-foreground">
              Cuando una orden queda lista para continuar (p. ej. al recibir las piezas), su trabajo pendiente se coloca solo en el
              primer hueco libre. Siempre puedes moverlo después.
            </span>
          </span>
          <Switch checked={form.autoPlanEnabled} onCheckedChange={(autoPlanEnabled) => update({ autoPlanEnabled })} />
        </label>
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
                aria-checked={form.breakPolicy === option.value}
                onClick={() => update({ breakPolicy: option.value })}
                className={cn(
                  'rounded-control border bg-background p-3 text-left transition-colors',
                  form.breakPolicy === option.value ? 'border-primary ring-1 ring-primary' : 'hover:bg-muted',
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
        {mutation.error ? <p className="text-sm text-destructive">{getErrorMessage(mutation.error)}</p> : null}
        {saved && !mutation.isPending ? <p className="text-sm text-success">Guardado</p> : null}
        <Button type="submit" disabled={mutation.isPending || Boolean(scheduleError)}>
          {mutation.isPending ? 'Guardando…' : 'Guardar cambios'}
        </Button>
      </div>
    </form>
  )
}

export function SettingsAgendaPage() {
  const settingsQuery = useQuery({ queryKey: queryKeys.settings, queryFn: getSettingsRequest })
  if (settingsQuery.isLoading) return <LoadingState label="Cargando ajustes…" />
  if (settingsQuery.error) return <ErrorState message={settingsQuery.error.message} />
  if (!settingsQuery.data) return null
  return <PlanningForm key={settingsQuery.data.updatedAt} settings={settingsQuery.data} />
}
