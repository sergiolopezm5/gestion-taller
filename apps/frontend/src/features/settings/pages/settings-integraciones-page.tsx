import { useMutation, useQuery } from '@tanstack/react-query'
import {
  getSettingsRequest,
  updateIntegrationSettingsRequest,
} from '@/features/settings/api/settings-api'
import { getErrorMessage } from '@/shared/api/http-client'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { Switch } from '@/components/ui/switch'
import { StatusBadge } from '@/shared/ui/status-badge'
import { ErrorState, LoadingState } from '@/shared/ui/states'
import { CalendarMigrationPanel } from '@/features/calendarIntegrations/components/calendar-migration-panel'

export function SettingsIntegracionesPage() {
  const settingsQuery = useQuery({
    queryKey: queryKeys.settings,
    queryFn: getSettingsRequest,
  })

  const enabledMutation = useMutation({
    mutationFn: updateIntegrationSettingsRequest,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.settings })
      await queryClient.invalidateQueries({ queryKey: queryKeys.vehicleFluidsAll })
    },
  })

  const settings = settingsQuery.data

  return (
    <div className="space-y-4">
      <header className="space-y-1 rounded-2xl border bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">Integraciones</h2>
        <p className="text-sm text-muted-foreground">
          Gestiona las funcionalidades externas disponibles para tu taller.
        </p>
      </header>

      <div className="rounded-2xl border bg-white p-5 shadow-sm">
        {settingsQuery.isLoading ? <LoadingState label="Cargando configuración..." /> : null}
        {settingsQuery.error ? <ErrorState message={getErrorMessage(settingsQuery.error)} /> : null}

        {settings ? (
          <div className="space-y-6">
            <IntegrationRow
              title="Consulta de matrícula automática"
              description="Al introducir una matrícula nueva, el sistema consulta automáticamente una base de datos externa para completar los datos del vehículo (marca, modelo, año, combustible, etc.)."
              allowed={settings.plateLookupAllowed}
              enabled={settings.plateLookupEnabled}
              isSaving={enabledMutation.isPending}
              onToggle={(enabled) => enabledMutation.mutate({ plateLookupEnabled: enabled })}
            />
            <IntegrationRow
              title="Consulta de fluidos por matrícula"
              description="Consulta las capacidades y los productos recomendados (aceite, refrigerante, caja…) desde la OT y la ficha del vehículo. La matrícula solo se envía a Castrol, Motul y Shell (Motul reutiliza el vehículo ya consultado en Castrol; para Eni, la matrícula puede ir a Castrol, y a Eni solo llega el identificador del vehículo); a IADA solo la marca, el modelo y el motor elegidos. Al pulsar un botón con el icono de enlace externo (TotalEnergies, Elf, Gulf, Repsol o Petronas), se abre la web de esa marca con la matrícula en la dirección. Nunca se envían datos del cliente ni del taller."
              allowed={settings.fluidsLookupAllowed}
              enabled={settings.fluidsLookupEnabled}
              isSaving={enabledMutation.isPending}
              onToggle={(enabled) => enabledMutation.mutate({ fluidsLookupEnabled: enabled })}
            />
            <CalendarMigrationPanel />
          </div>
        ) : null}
      </div>
    </div>
  )
}

function IntegrationRow({
  title,
  description,
  allowed,
  enabled,
  isSaving,
  onToggle,
}: {
  title: string
  description: string
  allowed: boolean
  enabled: boolean
  isSaving: boolean
  onToggle: (enabled: boolean) => void
}) {
  return (
    <div className="rounded-xl border overflow-hidden">
      {/* Fila principal */}
      <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <p className="font-medium">{title}</p>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          {allowed ? (
            <>
              <span className="text-sm text-muted-foreground">
                {enabled ? 'Activado' : 'Desactivado'}
              </span>
              <Switch
                checked={enabled}
                disabled={isSaving}
                onCheckedChange={onToggle}
                aria-label={title}
              />
            </>
          ) : (
            <div className="text-right">
              <StatusBadge tone="warning">No contratado</StatusBadge>
              <p className="mt-1.5 text-xs text-muted-foreground">
                Contacta con tu proveedor para activarla.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
