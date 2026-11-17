import { useId, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { ArrowRight, CalendarCheck2, Cloud, FileUp, LogOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  connectIcloudRequest,
  disconnectCalendarIntegrationRequest,
  getCalendarIntegrationsRequest,
  previewCalendarImportRequest,
  updateIntegrationCalendarRequest,
} from '@/features/calendarIntegrations/api/calendar-integrations-api'
import { ImportReviewDialog } from '@/features/calendarIntegrations/components/import-review-dialog'
import type { CalendarImportPreview, CalendarImportSource } from '@/features/calendarIntegrations/model/types'
import { invalidatePlanning } from '@/features/planning/hooks/use-planning'
import { getErrorMessage } from '@/shared/api/http-client'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { addDays, toDateOnly } from '@/shared/lib/date-time'
import { ErrorState, LoadingState } from '@/shared/ui/states'
import { useAppAlert } from '@/shared/ui/use-app-alert'
import { cn } from '@/lib/utils'

const MAX_FILE_BYTES = 12 * 1024 * 1024

function addMonths(date: Date, months: number) {
  const next = new Date(date)
  next.setMonth(next.getMonth() + months)
  return next
}

function Step({ number, title, children }: { number: number; title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-3 sm:grid-cols-[2rem_minmax(0,1fr)]">
      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary" aria-hidden="true">
        {number}
      </span>
      <div className="min-w-0 space-y-3">
        <h4 className="font-medium">{title}</h4>
        {children}
      </div>
    </section>
  )
}

/**
 * Migración del calendario de iCloud a la Agenda: se elige el origen (archivo
 * .ics o cuenta de iCloud) y el periodo, se revisa la clasificación y se importa.
 * Se puede repetir sin duplicar. Al terminar, se desconecta iCloud.
 */
export function CalendarMigrationPanel() {
  const { alert, confirm } = useAppAlert()
  const ids = { file: useId(), from: useId(), to: useId(), user: useId(), password: useId() }
  const [source, setSource] = useState<CalendarImportSource>('FILE')
  const [file, setFile] = useState<{ name: string; text: string } | null>(null)
  const [from, setFrom] = useState(() => toDateOnly())
  const [to, setTo] = useState(() => toDateOnly(addMonths(new Date(), 12)))
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [preview, setPreview] = useState<CalendarImportPreview | null>(null)
  const [previewVersion, setPreviewVersion] = useState(0)
  const [reviewOpen, setReviewOpen] = useState(false)

  const integrationsQuery = useQuery({
    queryKey: queryKeys.calendarIntegrations,
    queryFn: getCalendarIntegrationsRequest,
  })
  const icloud = integrationsQuery.data?.find((integration) => integration.provider === 'ICLOUD')

  const refreshIntegrations = () => queryClient.invalidateQueries({ queryKey: queryKeys.calendarIntegrations })

  const connectMutation = useMutation({
    mutationFn: connectIcloudRequest,
    onSuccess: async () => {
      setPassword('')
      await refreshIntegrations()
    },
  })

  const calendarMutation = useMutation({
    mutationFn: ({ id, isEnabled }: { id: string; isEnabled: boolean }) => updateIntegrationCalendarRequest(id, { isEnabled }),
    onSuccess: refreshIntegrations,
  })

  const previewMutation = useMutation({
    mutationFn: previewCalendarImportRequest,
    onSuccess: (result) => {
      setPreview(result)
      setPreviewVersion((value) => value + 1)
      setReviewOpen(true)
    },
  })

  const disconnectMutation = useMutation({
    mutationFn: disconnectCalendarIntegrationRequest,
    onSuccess: async () => {
      await Promise.all([
        refreshIntegrations(),
        invalidatePlanning(),
        queryClient.invalidateQueries({ queryKey: ['agenda-events'] }),
      ])
    },
  })

  const selectedCalendars = icloud?.calendars.filter((calendar) => calendar.isEnabled) ?? []
  const rangeInvalid = !from || !to || to < from
  const canPreview =
    !rangeInvalid && (source === 'FILE' ? Boolean(file) : Boolean(icloud) && selectedCalendars.length > 0)

  async function readFile(nextFile: File | undefined) {
    if (!nextFile) return
    if (nextFile.size > MAX_FILE_BYTES) {
      await alert({ tone: 'warning', title: 'Archivo demasiado grande', description: 'El máximo es 12 MB. Exporta un solo calendario cada vez.' })
      return
    }
    const text = await nextFile.text()
    if (!text.includes('BEGIN:VCALENDAR')) {
      await alert({ tone: 'warning', title: 'No es un calendario', description: 'Elige el archivo .ics que exporta la app Calendario.' })
      return
    }
    setFile({ name: nextFile.name, text })
  }

  function runPreview() {
    previewMutation.mutate({
      source,
      from,
      to,
      icsText: source === 'FILE' ? file?.text : undefined,
      calendarIds: source === 'ICLOUD' ? selectedCalendars.map((calendar) => calendar.id) : undefined,
    })
  }

  async function finishMigration() {
    if (!icloud) return
    const ok = await confirm({
      tone: 'warning',
      title: '¿Finalizar la migración?',
      description:
        'Se desconecta la cuenta de iCloud y se borra la contraseña guardada. ' +
        (icloud.syncedEvents
          ? `También se quitan de la Agenda los ${icloud.syncedEvents} eventos de solo lectura de la sincronización anterior. `
          : '') +
        'Las citas y eventos que hayas importado se quedan.',
      confirmAction: { label: 'Desconectar iCloud' },
      cancelAction: { label: 'Cancelar' },
    })
    if (!ok) return
    try {
      const result = await disconnectMutation.mutateAsync(icloud.id)
      await alert({
        tone: 'success',
        title: 'iCloud desconectado',
        description: `Migración terminada. ${result.deletedSyncedEvents} eventos de solo lectura eliminados${
          result.keptAppointments ? ` y ${result.keptAppointments} citas conservadas` : ''
        }. Ya puedes dejar de usar el calendario de iCloud.`,
      })
    } catch (error) {
      await alert({ tone: 'danger', title: 'No se pudo desconectar', description: getErrorMessage(error) })
    }
  }

  return (
    <div className="overflow-hidden rounded-xl border">
      <div className="space-y-1 p-5">
        <div className="flex items-center gap-2">
          <CalendarCheck2 className="h-4 w-4 text-muted-foreground" />
          <p className="font-medium">Pasar el calendario de iCloud a la Agenda</p>
        </div>
        <p className="text-sm text-muted-foreground">
          Trae tus citas de taller y el resto de eventos (médico, cursos, vacaciones…) para dejar de usar iCloud. Puedes
          repetirlo durante la transición: lo que ya está importado no se duplica.
        </p>
      </div>

      <div className="space-y-6 border-t bg-muted/20 p-5">
        {integrationsQuery.isLoading ? <LoadingState label="Cargando…" /> : null}
        {integrationsQuery.error ? <ErrorState message={integrationsQuery.error.message} /> : null}

        <Step number={1} title="¿De dónde lo traemos?">
          <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Origen">
            {(
              [
                { value: 'FILE', icon: FileUp, title: 'Archivo .ics', text: 'Exportado desde la app Calendario del Mac. No hace falta dar contraseñas.' },
                { value: 'ICLOUD', icon: Cloud, title: 'Cuenta de iCloud', text: 'Lee los calendarios directamente con una contraseña de app.' },
              ] as const
            ).map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={source === option.value}
                onClick={() => setSource(option.value)}
                className={cn(
                  'flex items-start gap-3 rounded-control border bg-background p-3 text-left transition-colors',
                  source === option.value ? 'border-primary ring-1 ring-primary' : 'hover:bg-muted',
                )}
              >
                <option.icon className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                <span>
                  <span className="block font-medium">{option.title}</span>
                  <span className="block text-sm text-muted-foreground">{option.text}</span>
                </span>
              </button>
            ))}
          </div>

          {source === 'FILE' ? (
            <div className="space-y-2 rounded-control border bg-background p-3">
              <p className="text-sm text-muted-foreground">
                En el Mac: abre <strong className="text-foreground">Calendario</strong>, selecciona el calendario en la barra lateral y
                usa <strong className="text-foreground">Archivo → Exportar → Exportar…</strong>. Repite con cada calendario.
              </p>
              <Label htmlFor={ids.file}>Archivo</Label>
              <Input
                id={ids.file}
                type="file"
                accept=".ics,text/calendar"
                onChange={(event) => void readFile(event.target.files?.[0])}
              />
              {file ? <p className="text-xs text-success">Listo: {file.name}</p> : null}
            </div>
          ) : (
            <div className="space-y-3 rounded-control border bg-background p-3">
              {icloud ? (
                <>
                  <p className="text-sm">
                    Conectado como <strong>{icloud.username}</strong>. Elige qué calendarios importar:
                  </p>
                  <ul className="divide-y rounded-control border">
                    {icloud.calendars.map((calendar) => (
                      <li key={calendar.id}>
                        <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm">
                          <input
                            type="checkbox"
                            className="h-4 w-4"
                            checked={calendar.isEnabled}
                            disabled={calendarMutation.isPending}
                            onChange={(event) => calendarMutation.mutate({ id: calendar.id, isEnabled: event.target.checked })}
                          />
                          {calendar.color ? (
                            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: calendar.color }} aria-hidden="true" />
                          ) : null}
                          <span className="truncate">{calendar.displayName}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                  {icloud.lastError ? <p className="text-sm text-destructive">{icloud.lastError}</p> : null}
                </>
              ) : (
                <form
                  className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end"
                  onSubmit={(event) => {
                    event.preventDefault()
                    connectMutation.mutate({ username: username.trim(), appSpecificPassword: password })
                  }}
                >
                  <div className="space-y-1.5">
                    <Label htmlFor={ids.user}>Apple ID</Label>
                    <Input
                      id={ids.user}
                      type="email"
                      autoComplete="username"
                      placeholder="tu-correo@icloud.com"
                      value={username}
                      onChange={(event) => setUsername(event.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={ids.password}>Contraseña de app</Label>
                    <Input
                      id={ids.password}
                      type="password"
                      autoComplete="off"
                      placeholder="xxxx-xxxx-xxxx-xxxx"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                    />
                  </div>
                  <Button type="submit" disabled={connectMutation.isPending || !username.trim() || !password}>
                    <Cloud className="h-4 w-4" />
                    {connectMutation.isPending ? 'Conectando…' : 'Conectar'}
                  </Button>
                  <p className="text-xs text-muted-foreground md:col-span-3">
                    No es tu contraseña de Apple: créala en appleid.apple.com → Inicio de sesión y seguridad → Contraseñas de apps. Se
                    guarda cifrada y se borra al finalizar la migración.
                  </p>
                  {connectMutation.error ? (
                    <p className="text-sm text-destructive md:col-span-3">{getErrorMessage(connectMutation.error)}</p>
                  ) : null}
                </form>
              )}
            </div>
          )}
        </Step>

        <Step number={2} title="¿Qué periodo?">
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1.5">
              <Label htmlFor={ids.from}>Desde</Label>
              <Input id={ids.from} type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="w-auto" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={ids.to}>Hasta</Label>
              <Input id={ids.to} type="date" value={to} onChange={(event) => setTo(event.target.value)} className="w-auto" />
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Button type="button" size="sm" variant="outline" onClick={() => {
                setFrom(toDateOnly())
                setTo(toDateOnly(addMonths(new Date(), 12)))
              }}>
                Próximos 12 meses
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => setFrom(toDateOnly(addDays(new Date(), -90)))}>
                Incluir los 3 últimos meses
              </Button>
            </div>
          </div>
          {rangeInvalid ? <p className="text-sm text-destructive">La fecha final debe ser posterior a la inicial.</p> : null}
        </Step>

        <Step number={3} title="Revisa e importa">
          <p className="text-sm text-muted-foreground">
            Verás cada evento clasificado como cita de taller (si lleva matrícula o palabras como “frenos” o “revisión”) o como
            evento (médico, curso, vacaciones, festivo…). Podrás cambiarlo antes de importar.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" disabled={!canPreview || previewMutation.isPending} onClick={runPreview}>
              {previewMutation.isPending ? 'Leyendo calendario…' : 'Revisar eventos'}
              <ArrowRight className="h-4 w-4" />
            </Button>
            {preview && !reviewOpen ? (
              <Button type="button" variant="ghost" onClick={() => setReviewOpen(true)}>
                Volver a la última revisión
              </Button>
            ) : null}
          </div>
          {previewMutation.error ? <p className="text-sm text-destructive">{getErrorMessage(previewMutation.error)}</p> : null}
        </Step>

        {icloud ? (
          <Step number={4} title="Cuando lo tengas todo, finaliza">
            <p className="text-sm text-muted-foreground">
              Desconecta iCloud para borrar la contraseña guardada
              {icloud.syncedEvents ? ` y quitar los ${icloud.syncedEvents} eventos de solo lectura que dejó la sincronización anterior` : ''}.
              Lo importado se queda en la Agenda.
            </p>
            <Button type="button" variant="outline" disabled={disconnectMutation.isPending} onClick={() => void finishMigration()}>
              <LogOut className="h-4 w-4" />
              {disconnectMutation.isPending ? 'Desconectando…' : 'Finalizar migración y desconectar iCloud'}
            </Button>
          </Step>
        ) : null}
      </div>

      {preview ? (
        <ImportReviewDialog key={previewVersion} preview={preview} open={reviewOpen} onOpenChange={setReviewOpen} />
      ) : null}
    </div>
  )
}
