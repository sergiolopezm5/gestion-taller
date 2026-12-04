export type TeamRole = 'OWNER' | 'SUPPORT'

export type SessionUser = {
  id: string
  email: string
  name: string
  role: TeamRole
  reauthValidUntil?: string | null
}

export type LoginResponse = {
  next: 'totp' | 'setup'
  mustChangePassword?: boolean
}

export type TwoFactorSetup = {
  otpauthUri: string
  secret: string
}

export type TwoFactorEnableResponse = {
  recoveryCodes: string[]
}

export const ROLE_LABEL: Record<TeamRole, string> = {
  OWNER: 'Propietario',
  SUPPORT: 'Soporte',
}
