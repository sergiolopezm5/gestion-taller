import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useReauth } from '@/features/auth/hooks/use-reauth'
import { createClient, deleteClient, getClient, listClients, updateClient } from '@/features/clients/api/clients-api'
import { invalidateInventory } from '@/shared/api/invalidate-inventory'
import { queryKeys, type InventoryFilters } from '@/shared/api/query-keys'

export function useClientList(filters: InventoryFilters, enabled = true) {
  return useQuery({
    queryKey: queryKeys.clients.list(filters),
    queryFn: () => listClients(filters),
    placeholderData: keepPreviousData,
    enabled,
  })
}

export function useClient(id: string) {
  return useQuery({ queryKey: queryKeys.clients.detail(id), queryFn: () => getClient(id) })
}

export function useClientMutations() {
  const queryClient = useQueryClient()
  const { withReauth } = useReauth()
  const onSuccess = () => invalidateInventory(queryClient)

  const create = useMutation({ mutationFn: createClient, onSuccess })
  const update = useMutation({ mutationFn: updateClient, onSuccess })
  const remove = useMutation({
    mutationFn: (input: Parameters<typeof deleteClient>[0]) => withReauth(() => deleteClient(input)),
    onSuccess,
  })
  return { create, update, remove }
}
