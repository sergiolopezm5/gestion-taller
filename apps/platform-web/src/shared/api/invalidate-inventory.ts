import type { QueryClient } from '@tanstack/react-query'
import { queryKeys } from '@/shared/api/query-keys'

/** Clientes, instancias y talleres se referencian entre sí (la baja cae en cascada): se invalidan juntos por prefijo. */
export function invalidateInventory(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.clients.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.instances.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.tenants.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.licenses.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.overview.all }),
  ])
}
