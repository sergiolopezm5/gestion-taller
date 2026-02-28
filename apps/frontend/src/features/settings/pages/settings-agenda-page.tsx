import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { getSettingsRequest, updateSettingsRequest } from '@/features/settings/api/settings-api'
import { SettingsForm } from '@/features/settings/components/settings-form'
import type { UpdateTenantSettingsDto } from '@/features/settings/model/types'
import { bulkUpsertScheduleSlotsRequest } from '@/features/schedule/api/schedule-api'
import { GenerateSlotsDialog } from '@/features/schedule/components/generate-slots-dialog'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { ErrorState, LoadingState } from '@/shared/ui/states'

export function SettingsAgendaPage() {
  const [isGenerateOpen, setIsGenerateOpen] = useState(false)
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

  const generateSlotsMutation = useMutation({
    mutationFn: (payload: {
      from: string
      to: string
      weekdays: number[]
      startTime: string
      endTime: string
      slotMinutes: number
      capacityPerSlotMinutes: number
    }) => bulkUpsertScheduleSlotsRequest(payload),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['schedule-slots'] }),
        queryClient.invalidateQueries({ queryKey: queryKeys.scheduleResources('CAPACITY') }),
      ])
      setIsGenerateOpen(false)
    },
  })

  return (
    <div className="space-y-4">
      <header className="space-y-1 rounded-2xl border bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">Agenda</h2>
        <p className="text-sm text-muted-foreground">
          Configura la agenda base y la política de inventario del tenant.
        </p>
        {settingsQuery.data ? (
          <div className="pt-2">
            <Button type="button" variant="outline" onClick={() => setIsGenerateOpen(true)}>
              Generar slots por defecto
            </Button>
          </div>
        ) : null}
      </header>

      <div className="rounded-2xl border bg-white p-5 shadow-sm">
        {settingsQuery.isLoading ? <LoadingState label="Cargando settings..." /> : null}
        {settingsQuery.error ? <ErrorState message={settingsQuery.error.message} /> : null}

        {settingsQuery.data ? (
          <>
            <SettingsForm
              settings={settingsQuery.data}
              isSaving={settingsMutation.isPending}
              serverError={settingsMutation.error?.message}
              onSubmit={(payload) => settingsMutation.mutate(payload)}
            />
            <GenerateSlotsDialog
              open={isGenerateOpen}
              onOpenChange={setIsGenerateOpen}
              settings={settingsQuery.data}
              isSubmitting={generateSlotsMutation.isPending}
              errorMessage={generateSlotsMutation.error?.message}
              onSubmit={(payload) => generateSlotsMutation.mutate(payload)}
            />
          </>
        ) : null}
      </div>
    </div>
  )
}
