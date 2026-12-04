import type { TeamRole } from '@/features/auth/model/types'

export type TeamMember = {
  id: string
  email: string
  name: string
  role: TeamRole
  active: boolean
  mustChangePassword?: boolean
  totpEnabled?: boolean
  lastLoginAt?: string | null
}

export type CreateTeamMemberInput = { email: string; name: string; role: TeamRole }

export type CreateTeamMemberResponse = {
  temporaryPassword: string
  user?: TeamMember
}
