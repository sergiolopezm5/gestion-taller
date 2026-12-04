import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useReauth } from '@/features/auth/hooks/use-reauth'
import {
  createDedicatedInstance,
  createSaasInstance,
  getInstance,
  listAlerts,
  listInstances,
  regenerateRegistrationToken,
  requestKeyRotation,
  resolveAlert,
  revokeKey,
  transitionInstance,
  updateInstance,
} from '@/features/instances/api/instances-api'
import { invalidateInventory } from '@/shared/api/invalidate-inventory'
import { queryKeys, type InventoryFilters } from '@/shared/api/query-keys'

export function useInstanceList(filters: InventoryFilters, enabled = true) {
  return useQuery({
    queryKey: queryKeys.instances.list(filters),
    queryFn: () => listInstances(filters),
    placeholderData: keepPreviousData,
    enabled,
  })
}

export function useInstance(id: string) {
  return useQuery({ queryKey: queryKeys.instances.detail(id), queryFn: () => getInstance(id) })
}

export function useInstanceAlerts(id: string, includeResolved: boolean) {
  return useQuery({
    queryKey: queryKeys.instances.alerts(id, includeResolved),
    queryFn: () => listAlerts(id, includeResolved),
    placeholderData: keepPreviousData,
  })
}

/** Las mutaciones que devuelven un secreto usan gcTime 0: el secreto no se queda en la caché. */
export function useInstanceMutations() {
  const queryClient = useQueryClient()
  const { withReauth } = useReauth()
  const onSuccess = () => invalidateInventory(queryClient)

  const createDedicated = useMutation({
    mutationFn: (input: Parameters<typeof createDedicatedInstance>[0]) => withReauth(() => createDedicatedInstance(input)),
    gcTime: 0,
    onSuccess,
  })
  const createSaas = useMutation({
    mutationFn: (input: Parameters<typeof createSaasInstance>[0]) => withReauth(() => createSaasInstance(input)),
    gcTime: 0,
    onSuccess,
  })
  const update = useMutation({ mutationFn: updateInstance, onSuccess })
  const regenerateToken = useMutation({ mutationFn: regenerateRegistrationToken, gcTime: 0, onSuccess })
  const transition = useMutation({
    mutationFn: (input: Parameters<typeof transitionInstance>[0]) => withReauth(() => transitionInstance(input)),
    onSuccess,
  })
  const resolve = useMutation({ mutationFn: resolveAlert, onSuccess })
  const rotateKey = useMutation({
    mutationFn: (input: Parameters<typeof requestKeyRotation>[0]) => withReauth(() => requestKeyRotation(input)),
    onSuccess,
  })
  const revoke = useMutation({
    mutationFn: (input: Parameters<typeof revokeKey>[0]) => withReauth(() => revokeKey(input)),
    gcTime: 0,
    onSuccess,
  })
  return { createDedicated, createSaas, update, regenerateToken, transition, resolve, rotateKey, revoke }
}
