import { useMutation, useQuery } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/model/auth-store'
import { isSuperAdmin } from '@/features/auth/lib/permissions'
import {
  adminUpdateTenantFeaturesRequest,
  getSettingsRequest,
  updateIntegrationSettingsRequest,
} from '@/features/settings/api/settings-api'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { ErrorState, LoadingState } from '@/shared/ui/states'
import { CalendarMigrationPanel } from '@/features/calendarIntegrations/components/calendar-migration-panel'

export function SettingsIntegracionesPage() {
  const { user } = useAuth()
  const superAdmin = isSuperAdmin(user?.role)

  const settingsQuery = useQuery({
    queryKey: queryKeys.settings,
    queryFn: getSettingsRequest,
  })

  const enabledMutation = useMutation({
    mutationFn: updateIntegrationSettingsRequest,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.settings })
    },
  })

  const allowedMutation = useMutation({
    mutationFn: ({ allowed }: { allowed: boolean }) =>
      adminUpdateTenantFeaturesRequest(settingsQuery.data!.tenantId, {
        plateLookupAllowed: allowed,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.settings })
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
        {settingsQuery.error ? <ErrorState message={settingsQuery.error.message} /> : null}

        {settings ? (
          <div className="space-y-6">
            <IntegrationRow
              title="Consulta de matrícula automática"
              description="Al introducir una matrícula nueva, el sistema consulta automáticamente una base de datos externa para completar los datos del vehículo (marca, modelo, año, combustible, etc.)."
              allowed={settings.plateLookupAllowed}
              enabled={settings.plateLookupEnabled}
              isSaving={enabledMutation.isPending}
              onToggle={(enabled) => enabledMutation.mutate({ plateLookupEnabled: enabled })}
              superAdmin={superAdmin}
              isSavingAllowed={allowedMutation.isPending}
              onToggleAllowed={(allowed) => allowedMutation.mutate({ allowed })}
            />
            <CalendarMigrationPanel />
          </div>
        ) : null}
      </div>
    </div>
  )
}

function Toggle({
  checked,
  disabled,
  onChange,
}: {
  checked: boolean
  disabled: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={[
        'relative inline-flex h-6 w-11 cursor-pointer items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
        checked ? 'bg-primary' : 'bg-input',
      ].join(' ')}
    >
      <span
        className={[
          'pointer-events-none inline-block h-5 w-5 rounded-full bg-background shadow-lg ring-0 transition-transform',
          checked ? 'translate-x-5' : 'translate-x-0.5',
        ].join(' ')}
      />
    </button>
  )
}

function IntegrationRow({
  title,
  description,
  allowed,
  enabled,
  isSaving,
  onToggle,
  superAdmin,
  isSavingAllowed,
  onToggleAllowed,
}: {
  title: string
  description: string
  allowed: boolean
  enabled: boolean
  isSaving: boolean
  onToggle: (enabled: boolean) => void
  superAdmin: boolean
  isSavingAllowed: boolean
  onToggleAllowed: (allowed: boolean) => void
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
              <Toggle checked={enabled} disabled={isSaving} onChange={onToggle} />
            </>
          ) : (
            <div className="text-right">
              <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-700">
                No contratado
              </span>
              <p className="mt-1.5 text-xs text-muted-foreground">
                Contacta con el administrador para activarla.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Sección de administración — solo SUPERADMIN, temporal hasta panel SaaS */}
      {superAdmin ? (
        <div className="flex items-center justify-between border-t bg-muted/40 px-5 py-3">
          <p className="text-xs font-medium text-muted-foreground">
            Disponibilidad del tenant
            <span className="ml-2 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              Admin
            </span>
          </p>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">
              {allowed ? 'Disponible' : 'No disponible'}
            </span>
            <Toggle
              checked={allowed}
              disabled={isSavingAllowed}
              onChange={onToggleAllowed}
            />
          </div>
        </div>
      ) : null}
    </div>
  )
}
