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
import { useLocation } from 'react-router-dom'

type MobileDetailTopbarContextValue = {
  registration?: {
    pathname: string
    title: string
  }
  setRegistration: (
    registration?: { pathname: string; title: string },
  ) => void
  canGoBackWithinApp: boolean
}

const MobileDetailTopbarContext =
  createContext<MobileDetailTopbarContextValue | null>(null)

export function MobileDetailTopbarProvider({
  children,
}: {
  children: ReactNode
}) {
  useLocation()
  const [registration, setRegistrationState] =
    useState<MobileDetailTopbarContextValue['registration']>()
  const [initialHistoryIndex] = useState<number | null>(
    () =>
      typeof window !== 'undefined' &&
      typeof window.history.state?.idx === 'number'
        ? (window.history.state.idx as number)
        : null,
  )
  const setRegistration = useCallback(
    (next?: { pathname: string; title: string }) =>
      setRegistrationState(next),
    [],
  )
  const historyIndex =
    typeof window !== 'undefined' &&
    typeof window.history.state?.idx === 'number'
      ? (window.history.state.idx as number)
      : null
  const canGoBackWithinApp =
    initialHistoryIndex !== null &&
    historyIndex !== null &&
    historyIndex > initialHistoryIndex

  const value = useMemo(
    () => ({ registration, setRegistration, canGoBackWithinApp }),
    [canGoBackWithinApp, registration, setRegistration],
  )

  return (
    <MobileDetailTopbarContext.Provider value={value}>
      {children}
    </MobileDetailTopbarContext.Provider>
  )
}

export function useMobileDetailTopbar(title?: string) {
  const pathname = useLocation().pathname
  const setRegistration =
    useContext(MobileDetailTopbarContext)?.setRegistration

  useEffect(() => {
    if (!setRegistration || !title) return
    setRegistration({ pathname, title })
    return () => setRegistration(undefined)
  }, [pathname, setRegistration, title])
}

export function useRegisteredMobileDetailTitle(pathname: string) {
  const registration =
    useContext(MobileDetailTopbarContext)?.registration
  return registration?.pathname === pathname
    ? registration.title
    : undefined
}

export function useCanGoBackWithinApp() {
  return (
    useContext(MobileDetailTopbarContext)?.canGoBackWithinApp ??
    false
  )
}
