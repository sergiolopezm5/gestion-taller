import { useContext } from 'react'
import { ReauthContext } from '@/features/auth/components/reauth-context'

export function useReauth() {
  const context = useContext(ReauthContext)
  if (!context) throw new Error('useReauth must be used within ReauthProvider')
  return context
}
