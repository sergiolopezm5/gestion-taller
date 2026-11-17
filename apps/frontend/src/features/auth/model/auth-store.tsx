/* eslint-disable react-refresh/only-export-components */
import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getMeRequest, loginRequest } from '@/features/auth/api/auth-api'
import type { CurrentUser, LoginDto } from '@/features/auth/model/types'
import { queryKeys } from '@/shared/api/query-keys'
import { clearToken, getToken, setToken } from '@/shared/lib/storage'

type AuthContextValue = {
  token: string | null
  user: CurrentUser | null
  isAuthenticated: boolean
  isChecking: boolean
  login: (payload: LoginDto) => Promise<void>
  logout: () => void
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
  const value = useMemo<AuthContextValue>(
    () => ({
      token,
      user: meQuery.data?.user ?? null,
      isAuthenticated: Boolean(token && meQuery.data?.user),
      isChecking: Boolean(token) && meQuery.isLoading,
      login: async (payload: LoginDto) => {
        const response = await loginRequest(payload)
        setToken(response.access_token)
        setAuthToken(response.access_token)
        await queryClient.invalidateQueries({ queryKey: queryKeys.me })
      },
      logout: () => {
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
