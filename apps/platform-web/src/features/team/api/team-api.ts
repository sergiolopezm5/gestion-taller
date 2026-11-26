import { httpRequest } from '@/shared/api/http-client'
import type {
  CreateTeamMemberInput,
  CreateTeamMemberResponse,
  TeamMember,
} from '@/features/team/model/types'
import type { TeamRole } from '@/features/auth/model/types'

export function listTeam() {
  return httpRequest<TeamMember[]>('/team')
}

export function createTeamMember(input: CreateTeamMemberInput) {
  return httpRequest<CreateTeamMemberResponse>('/team', { method: 'POST', body: input })
}

export function changeTeamRole(input: { id: string; role: TeamRole }) {
  return httpRequest<unknown>(`/team/${encodeURIComponent(input.id)}/role`, {
    method: 'PATCH',
    body: { role: input.role },
  })
}

export type TeamAction = 'deactivate' | 'reactivate' | 'reset-2fa' | 'revoke-sessions'

export function runTeamAction(input: { id: string; action: TeamAction }) {
  return httpRequest<{ temporaryPassword?: string }>(`/team/${encodeURIComponent(input.id)}/${input.action}`, {
    method: 'POST',
  })
}
