import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useReauth } from '@/features/auth/hooks/use-reauth'
import { getLicense, putLicense } from '@/features/licenses/api/licenses-api'
import type { LicenseTarget } from '@/features/licenses/model/types'
import { queryKeys } from '@/shared/api/query-keys'

const keyOf = (target: LicenseTarget) =>
  target.kind === 'instance' ? queryKeys.licenses.instance(target.instanceId) : queryKeys.licenses.tenant(target.instanceId, target.tenantId)

export function useLicense(target: LicenseTarget) {
  return useQuery({ queryKey: keyOf(target), queryFn: () => getLicense(target) })
}

/** Una licencia cambia la propia licencia y el recuento "Sin licencia" de Inicio. */
export function useLicenseMutation() {
  const queryClient = useQueryClient()
  const { withReauth } = useReauth()
  return useMutation({
    mutationFn: (input: Parameters<typeof putLicense>[0]) => withReauth(() => putLicense(input)),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.licenses.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.overview.all }),
      ]),
  })
}
