import { useSession } from '@/features/auth/hooks/use-session'

export function useIsOwner() {
  return useSession().data?.role === 'OWNER'
}
