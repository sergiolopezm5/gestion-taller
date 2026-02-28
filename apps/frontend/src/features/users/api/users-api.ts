import { httpRequest } from '@/shared/api/http-client'
import type { AssignableUser } from '@/features/users/model/types'

export function getAssignableUsersRequest() {
  return httpRequest<AssignableUser[]>('/users/assignable')
}
