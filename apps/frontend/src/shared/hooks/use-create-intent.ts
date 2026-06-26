import { useCallback, useEffect } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { useAuth } from '@/features/auth/model/auth-store'
import {
  CREATE_ACTIONS,
  canUseCreateIntent,
  isCreateIntent,
  type CreateIntent,
} from '@/shared/config/create-actions'

const INTENT_PREFILL_KEYS = ['date', 'mode', 'start']

export function useCreateIntent(intent: CreateIntent) {
  const { user } = useAuth()
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedIntent = searchParams.get('create')
  const allowed = canUseCreateIntent(intent, user?.role)
  const requested =
    requestedIntent === intent &&
    allowed &&
    CREATE_ACTIONS[intent].path === location.pathname

  const clear = useCallback(() => {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current)
        next.delete('create')
        INTENT_PREFILL_KEYS.forEach((key) => next.delete(key))
        return next
      },
      { replace: true },
    )
  }, [setSearchParams])

  const request = useCallback(
    (prefill?: Record<string, string>) => {
      if (!allowed) return
      setSearchParams((current) => {
        const next = new URLSearchParams(current)
        next.set('create', intent)
        Object.entries(prefill ?? {}).forEach(([key, value]) => next.set(key, value))
        return next
      })
    },
    [allowed, intent, setSearchParams],
  )

  return {
    requested,
    request,
    clear,
    params: searchParams,
  }
}

export function useCreateIntentGuard() {
  const { user } = useAuth()
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedIntent = searchParams.get('create')

  useEffect(() => {
    if (!requestedIntent) return
    const valid =
      isCreateIntent(requestedIntent) &&
      CREATE_ACTIONS[requestedIntent].path === location.pathname &&
      canUseCreateIntent(requestedIntent, user?.role)
    if (valid) return

    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current)
        next.delete('create')
        INTENT_PREFILL_KEYS.forEach((key) => next.delete(key))
        return next
      },
      { replace: true },
    )
  }, [location.pathname, requestedIntent, setSearchParams, user?.role])
}
