/* eslint-disable react-refresh/only-export-components */
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getMeRequest, loginRequest } from '@/features/auth/api/auth-api'
import type { CurrentUser, LoginDto } from '@/features/auth/model/types'
import { queryKeys } from '@/shared/api/query-keys'
import { clearToken, getToken, setToken } from '@/shared/lib/storage'
import { cleanupPushOnLogout, closeShownNotifications } from '@/shared/pwa/push-client'
import { forgetAfterLoginOnLogout } from '@/features/auth/lib/after-login'
import { clearSessionExpiredNotice, expireSession, onSessionExpired } from '@/shared/api/session-expiry'
import { isTokenExpired } from '@/shared/lib/jwt'

/** La baja del push nunca retrasa el cierre de sesión más de esto (el DELETE ya corta a los 3 s). */
const PUSH_CLEANUP_MAX_MS = 4000

type AuthContextValue = {
  token: string | null
  user: CurrentUser | null
  isAuthenticated: boolean
  isChecking: boolean
  login: (payload: LoginDto) => Promise<void>
  /** Cierre de sesión explícito: da de baja los avisos de este dispositivo antes de borrar el token. */
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [token, setAuthToken] = useState<string | null>(() => getToken())

  const meQuery = useQuery({
    queryKey: queryKeys.me,
    queryFn: () => getMeRequest(),
    enabled: Boolean(token),
    retry: false,
  })

  // Sesión caducada (T-0056): un 401 con sesión o un `exp` pasado. El token ya está borrado;
  // `RequireAuth` guarda la ruta y lleva al login. La suscripción push se queda (D-366).
  useEffect(() => {
    const unsubscribe = onSessionExpired(() => {
      setAuthToken(null)
      queryClient.clear()
      void closeShownNotifications()
    })

    // Al arrancar y al volver a la pestaña o a la PWA, sin esperar a una petición. La TV no usa la sesión.
    const checkExpiry = () => {
      if (window.location.pathname.startsWith('/tv/')) return
      const stored = getToken()
      if (stored && isTokenExpired(stored)) {
        expireSession(stored)
      } else if (!stored) {
        // Otra ventana (la PWA o una pestaña) cerró la sesión: esta tampoco la tiene ya.
        setAuthToken((current) => {
          if (current) queryClient.clear()
          return null
        })
      }
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') checkExpiry()
    }
    checkExpiry()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      unsubscribe()
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [queryClient])

  const value = useMemo<AuthContextValue>(
    () => ({
      token,
      user: meQuery.data?.user ?? null,
      isAuthenticated: Boolean(token && meQuery.data?.user),
      isChecking: Boolean(token) && meQuery.isLoading,
      login: async (payload: LoginDto) => {
        const response = await loginRequest(payload)
        setToken(response.access_token)
        clearSessionExpiredNotice()
        setAuthToken(response.access_token)
        await queryClient.invalidateQueries({ queryKey: queryKeys.me })
      },
      logout: async () => {
        // §6.7 y D-263: antes de clearToken(), que el DELETE necesita el JWT. Si falla, se cierra igual.
        await Promise.race([
          cleanupPushOnLogout().catch(() => undefined),
          new Promise((resolve) => setTimeout(resolve, PUSH_CLEANUP_MAX_MS)),
        ])
        forgetAfterLoginOnLogout()
        clearSessionExpiredNotice()
        clearToken()
        setAuthToken(null)
        queryClient.clear()
      },
    }),
    [meQuery.data?.user, meQuery.isLoading, queryClient, token],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider')
  }

  return context
}
