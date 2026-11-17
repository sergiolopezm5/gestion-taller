import { useMutation, useQuery } from '@tanstack/react-query'
import { Switch } from '@/components/ui/switch'
import { getSettingsRequest, updateSettingsRequest } from '@/features/settings/api/settings-api'
import { getErrorMessage } from '@/shared/api/http-client'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'

/** Interruptores generales de inventario del taller. */
export function TenantInventoryToggles({ canWrite }: { canWrite: boolean }) {
  const settingsQuery = useQuery({ queryKey: queryKeys.settings, queryFn: getSettingsRequest })
  const mutation = useMutation({
    mutationFn: (payload: { trackInventory?: boolean; allowNegativeStock?: boolean }) => updateSettingsRequest(payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.settings })
    },
  })
  const settings = settingsQuery.data
  if (!settings) return null

  return (
    <section className="space-y-3 rounded-surface border bg-card p-4">
      <label className="flex items-start justify-between gap-4">
        <span>
          <span className="block text-sm font-medium">Controlar stock</span>
          <span className="block text-xs text-muted-foreground">Descuenta existencias al usar materiales en las órdenes.</span>
        </span>
        <Switch
          checked={settings.trackInventory}
          disabled={!canWrite || mutation.isPending}
          onCheckedChange={(trackInventory) => mutation.mutate({ trackInventory })}
        />
      </label>
      <label className="flex items-start justify-between gap-4">
        <span>
          <span className="block text-sm font-medium">Permitir stock negativo</span>
          <span className="block text-xs text-muted-foreground">Deja usar materiales aunque el stock registrado no llegue.</span>
        </span>
        <Switch
          checked={settings.allowNegativeStock}
          disabled={!canWrite || mutation.isPending}
          onCheckedChange={(allowNegativeStock) => mutation.mutate({ allowNegativeStock })}
        />
      </label>
      {mutation.error ? <p className="text-sm text-destructive">{getErrorMessage(mutation.error)}</p> : null}
    </section>
  )
}
