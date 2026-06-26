/* eslint-disable react-refresh/only-export-components */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { CreateActionRequest } from '@/shared/config/create-actions'

type MobileCreateActionsContextValue = {
  actions?: CreateActionRequest[]
  setActions: (actions?: CreateActionRequest[]) => void
}

const MobileCreateActionsContext =
  createContext<MobileCreateActionsContextValue | null>(null)

export function MobileCreateActionsProvider({ children }: { children: ReactNode }) {
  const [actions, setActionsState] = useState<CreateActionRequest[]>()
  const setActions = useCallback((next?: CreateActionRequest[]) => {
    setActionsState(next)
  }, [])
  const value = useMemo(() => ({ actions, setActions }), [actions, setActions])

  return (
    <MobileCreateActionsContext.Provider value={value}>
      {children}
    </MobileCreateActionsContext.Provider>
  )
}

export function useMobileCreateActions(actions?: CreateActionRequest[]) {
  const setActions = useContext(MobileCreateActionsContext)?.setActions
  const signature = JSON.stringify(actions ?? null)

  useEffect(() => {
    if (!setActions) return
    setActions(actions)
    return () => setActions(undefined)
    // The serialized signature keeps page-level prefill changes explicit and stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setActions, signature])
}

export function useRegisteredMobileCreateActions() {
  return useContext(MobileCreateActionsContext)?.actions
}
