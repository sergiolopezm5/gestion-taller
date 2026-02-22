import { useMutation, useQuery } from '@tanstack/react-query'
import { getSettingsRequest, updateSettingsRequest } from '@/features/settings/api/settings-api'
import { SettingsForm } from '@/features/settings/components/settings-form'
import type { UpdateTenantSettingsDto } from '@/features/settings/model/types'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { ErrorState, LoadingState } from '@/shared/ui/states'

export function SettingsPage() {
  const settingsQuery = useQuery({
    queryKey: queryKeys.settings,
    queryFn: getSettingsRequest,
  })

  const settingsMutation = useMutation({
    mutationFn: (payload: UpdateTenantSettingsDto) => updateSettingsRequest(payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.settings })
    },
  })

  return (
    <section className="space-y-4">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">Settings del taller</h1>
        <p className="text-sm text-muted-foreground">
          Configura la agenda base y el comportamiento de inventario del tenant.
        </p>
      </header>

      {settingsQuery.isLoading ? <LoadingState label="Cargando settings..." /> : null}
      {settingsQuery.error ? <ErrorState message={settingsQuery.error.message} /> : null}

      {settingsQuery.data ? (
        <SettingsForm
          settings={settingsQuery.data}
          isSaving={settingsMutation.isPending}
          serverError={settingsMutation.error?.message}
          onSubmit={(payload) => settingsMutation.mutate(payload)}
        />
      ) : null}
    </section>
  )
}
