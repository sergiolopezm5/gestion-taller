import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useReauth } from '@/features/auth/hooks/use-reauth'
import {
  changeTeamRole,
  createTeamMember,
  listTeam,
  runTeamAction,
} from '@/features/team/api/team-api'
import { queryKeys } from '@/shared/api/query-keys'

export function useTeamList(enabled = true) {
  return useQuery({ queryKey: queryKeys.team.list(), queryFn: listTeam, enabled })
}

/** Las mutaciones sensibles piden el TOTP de nuevo si la API lo exige. */
export function useTeamMutations() {
  const queryClient = useQueryClient()
  const { withReauth } = useReauth()
  const invalidate = () => queryClient.invalidateQueries({ queryKey: queryKeys.team.all })

  const create = useMutation({
    mutationFn: (input: Parameters<typeof createTeamMember>[0]) => withReauth(() => createTeamMember(input)),
    gcTime: 0,
    onSuccess: invalidate,
  })
  const changeRole = useMutation({
    mutationFn: (input: Parameters<typeof changeTeamRole>[0]) => withReauth(() => changeTeamRole(input)),
    onSuccess: invalidate,
  })
  const action = useMutation({
    mutationFn: (input: Parameters<typeof runTeamAction>[0]) => withReauth(() => runTeamAction(input)),
    gcTime: 0,
    onSuccess: invalidate,
  })

  return { create, changeRole, action }
}
