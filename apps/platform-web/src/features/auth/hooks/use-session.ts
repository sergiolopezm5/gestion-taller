import { useQuery } from '@tanstack/react-query'
import { getMe } from '@/features/auth/api/auth-api'
import { queryKeys } from '@/shared/api/query-keys'

export function useSession() {
  return useQuery({
    queryKey: queryKeys.auth.me,
    queryFn: getMe,
    retry: false,
    refetchOnWindowFocus: false,
  })
}
