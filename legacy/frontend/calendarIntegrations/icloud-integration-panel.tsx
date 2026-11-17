import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { CalendarSync, Cloud, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  connectIcloudRequest,
  getCalendarIntegrationsRequest,
  syncCalendarIntegrationRequest,
  updateIntegrationCalendarRequest,
} from '@/features/calendarIntegrations/api/calendar-integrations-api'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { ErrorState, LoadingState } from '@/shared/ui/states'

function formatDateTime(value: string | null) {
  if (!value) return 'Nunca'
  return new Date(value).toLocaleString('es-ES', {
    dateStyle: 'short',
    timeStyle: 'short',
  })
}

export function IcloudIntegrationPanel() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const integrationsQuery = useQuery({
    queryKey: queryKeys.calendarIntegrations,
    queryFn: getCalendarIntegrationsRequest,
  })

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.calendarIntegrations }),
      queryClient.invalidateQueries({ queryKey: ['agenda-events'] }),
    ])
  }

  const connectMutation = useMutation({
    mutationFn: connectIcloudRequest,
    onSuccess: async () => {
      setPassword('')
      await invalidate()
    },
  })

  const calendarMutation = useMutation({
    mutationFn: ({ id, isEnabled }: { id: string; isEnabled: boolean }) =>
      updateIntegrationCalendarRequest(id, { isEnabled }),
    onSuccess: invalidate,
  })

  const syncMutation = useMutation({
    mutationFn: syncCalendarIntegrationRequest,
    onSuccess: invalidate,
  })

  const icloud = integrationsQuery.data?.find((integration) => integration.provider === 'ICLOUD')

  return (
    <div className="rounded-xl border overflow-hidden">
      <div className="flex flex-col gap-4 p-5 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Cloud className="h-4 w-4 text-muted-foreground" />
            <p className="font-medium">Calendario iCloud</p>
          </div>
          <p className="text-sm text-muted-foreground">
            Importa calendarios de una cuenta compartida iCloud en modo solo lectura.
          </p>
          {icloud ? (
            <p className="text-xs text-muted-foreground">
              Conectado como {icloud.username} · Última sincronización: {formatDateTime(icloud.lastSyncAt)}
            </p>
          ) : null}
        </div>

        {icloud ? (
          <Button
            type="button"
            variant="outline"
            disabled={syncMutation.isPending}
            onClick={() => syncMutation.mutate(icloud.id)}
          >
            <RefreshCw className="h-4 w-4" />
            {syncMutation.isPending ? 'Sincronizando...' : 'Sincronizar ahora'}
          </Button>
        ) : null}
      </div>

      <div className="border-t bg-muted/20 p-5">
        {integrationsQuery.isLoading ? <LoadingState label="Cargando integración..." /> : null}
        {integrationsQuery.error ? <ErrorState message={integrationsQuery.error.message} /> : null}
        {connectMutation.error ? <ErrorState message={connectMutation.error.message} /> : null}
        {syncMutation.error ? <ErrorState message={syncMutation.error.message} /> : null}

        <form
          className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"
          onSubmit={(event) => {
            event.preventDefault()
            connectMutation.mutate({ username: username.trim(), appSpecificPassword: password })
          }}
        >
          <Input
            type="email"
            placeholder="apple-id@icloud.com"
            value={username || icloud?.username || ''}
            onChange={(event) => setUsername(event.target.value)}
          />
          <Input
            type="password"
            placeholder="Contraseña específica de app"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <Button type="submit" disabled={connectMutation.isPending || !password || !(username || icloud?.username)}>
            <CalendarSync className="h-4 w-4" />
            {icloud ? 'Actualizar conexión' : 'Conectar'}
          </Button>
        </form>

        {icloud?.lastError ? (
          <p className="mt-3 rounded-md border border-destructive/20 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {icloud.lastError}
          </p>
        ) : null}

        {icloud?.calendars.length ? (
          <div className="mt-4 divide-y rounded-lg border bg-background">
            {icloud.calendars.map((calendar) => (
              <div key={calendar.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{calendar.displayName}</p>
                  <p className="text-xs text-muted-foreground">
                    Último sync: {formatDateTime(calendar.lastSyncedAt)}
                  </p>
                </div>
                <label className="flex items-center gap-2 text-sm">
                  <span>{calendar.isEnabled ? 'Activo' : 'Inactivo'}</span>
                  <input
                    type="checkbox"
                    checked={calendar.isEnabled}
                    disabled={calendarMutation.isPending}
                    onChange={(event) =>
                      calendarMutation.mutate({ id: calendar.id, isEnabled: event.target.checked })
                    }
                    className="h-4 w-4"
                  />
                </label>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  )
}
