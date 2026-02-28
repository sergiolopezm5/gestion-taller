export type AssignableUserRole = 'ADMIN' | 'MECHANIC'

export type AssignableUser = {
  id: string
  email: string
  role: AssignableUserRole
}
