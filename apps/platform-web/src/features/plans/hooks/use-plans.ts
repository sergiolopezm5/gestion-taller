import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useReauth } from '@/features/auth/hooks/use-reauth'
import { createPlan, deactivatePlan, listPlans, reactivatePlan, updatePlan } from '@/features/plans/api/plans-api'
import { queryKeys } from '@/shared/api/query-keys'

export function usePlanList() {
  return useQuery({ queryKey: queryKeys.plans.list(), queryFn: listPlans })
}

/** Un plan cambia los planes y las licencias que lo muestran. */
export function usePlanMutations() {
  const queryClient = useQueryClient()
  const { withReauth } = useReauth()
  const onSuccess = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.plans.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.licenses.all }),
    ])

  const create = useMutation({
    mutationFn: (input: Parameters<typeof createPlan>[0]) => withReauth(() => createPlan(input)),
    onSuccess,
  })
  const update = useMutation({
    mutationFn: (input: Parameters<typeof updatePlan>[0]) => withReauth(() => updatePlan(input)),
    onSuccess,
  })
  const deactivate = useMutation({
    mutationFn: (id: string) => withReauth(() => deactivatePlan(id)),
    onSuccess,
  })
  const reactivate = useMutation({
    mutationFn: (id: string) => withReauth(() => reactivatePlan(id)),
    onSuccess,
  })
  return { create, update, deactivate, reactivate }
}
