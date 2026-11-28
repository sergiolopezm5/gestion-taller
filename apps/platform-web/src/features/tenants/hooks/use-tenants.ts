import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useReauth } from '@/features/auth/hooks/use-reauth'
import {
  assignTenant,
  createTenant,
  getTenant,
  listTenants,
  regenerateActivationCode,
  renameTenant,
  transitionTenant,
} from '@/features/tenants/api/tenants-api'
import { invalidateInventory } from '@/shared/api/invalidate-inventory'
import { queryKeys, type InventoryFilters } from '@/shared/api/query-keys'

export function useTenantList(instanceId: string, filters: InventoryFilters, enabled = true) {
  return useQuery({
    queryKey: queryKeys.tenants.list(instanceId, filters),
    queryFn: () => listTenants(instanceId, filters),
    placeholderData: keepPreviousData,
    enabled,
  })
}

export function useTenant(instanceId: string, id: string) {
  return useQuery({ queryKey: queryKeys.tenants.detail(instanceId, id), queryFn: () => getTenant(instanceId, id) })
}

export function useTenantMutations() {
  const queryClient = useQueryClient()
  const { withReauth } = useReauth()
  const onSuccess = () => invalidateInventory(queryClient)

  const create = useMutation({
    mutationFn: (input: Parameters<typeof createTenant>[0]) => withReauth(() => createTenant(input)),
    gcTime: 0,
    onSuccess,
  })
  const rename = useMutation({ mutationFn: renameTenant, onSuccess })
  const regenerateCode = useMutation({
    mutationFn: (input: Parameters<typeof regenerateActivationCode>[0]) => withReauth(() => regenerateActivationCode(input)),
    gcTime: 0,
    onSuccess,
  })
  const transition = useMutation({
    mutationFn: (input: Parameters<typeof transitionTenant>[0]) => withReauth(() => transitionTenant(input)),
    onSuccess,
  })
  const assign = useMutation({
    mutationFn: (input: Parameters<typeof assignTenant>[0]) => withReauth(() => assignTenant(input)),
    onSuccess,
  })
  return { create, rename, regenerateCode, transition, assign }
}
