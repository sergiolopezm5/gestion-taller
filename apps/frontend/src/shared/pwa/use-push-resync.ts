import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { queryKeys } from '@/shared/api/query-keys'
import { getPushConfig } from './push-api'
import { hasPushSupport, notificationPermission, resyncPushSubscription } from './push-client'

let resyncedFor: string | null = null

/**
 * Una vez por arranque y usuario con sesión (D-265): si el navegador ya tiene suscripción y
 * permiso, se reenvía o se renueva. Sin permiso concedido no se hace nada ni se pide permiso.
 */
export function usePushResync(userId: string | undefined) {
  const queryClient = useQueryClient()
  useEffect(() => {
    if (!userId || resyncedFor === userId) return
    if (!hasPushSupport() || notificationPermission() !== 'granted') return
    resyncedFor = userId
    void queryClient
      .fetchQuery({ queryKey: queryKeys.pushConfig, queryFn: getPushConfig, staleTime: 5 * 60_000 })
      .then((config) => resyncPushSubscription(config))
      .catch(() => undefined)
  }, [queryClient, userId])
}
