/* eslint-disable react-refresh/only-export-components */
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getMeRequest, loginRequest, logoutRequest } from '@/features/auth/api/auth-api'
import type { CurrentUser, LoginDto, MeResponse } from '@/features/auth/model/types'
import { queryKeys } from '@/shared/api/query-keys'
import { clearAccessToken, getAccessToken, setAccessToken, subscribeAccessToken } from '@/shared/api/access-token'
import { refreshSession, withSessionLock } from '@/shared/api/session-refresh'
import { cleanupPushOnLogout, closeShownNotifications } from '@/shared/pwa/push-client'
import { forgetAfterLoginOnLogout } from '@/features/auth/lib/after-login'
import { clearSessionExpiredNotice, expireSession, onSessionExpired } from '@/shared/api/session-expiry'
import {
  blockDraftWrites,
  clearUserDrafts,
  purgeDraftsOnSignIn,
  purgeExpiredDrafts,
  unblockDraftWrites,
} from '@/shared/forms/form-draft-storage'
import { decodeJwtPayload } from '@/shared/lib/jwt'

/** La baja del push nunca retrasa el cierre de sesión más de esto (el DELETE ya corta a los 3 s). */
const PUSH_CLEANUP_MAX_MS = 4000
/** Al volver a la pestaña se renueva si el token de acceso caduca en menos de esto. */
const RENEW_BEFORE_EXPIRY_MS = 60_000
/** Arranque con fallo pasajero (429, 5xx, red): reintentos y espera máxima entre ellos. */
const BOOT_MAX_RETRIES = 3
const BOOT_RETRY_BASE_MS = 2000
const BOOT_RETRY_MAX_MS = 15_000
/** Espera antes de reintentar el `POST /auth/logout` que ha fallado. */
const LOGOUT_RETRY_MS = 1000
/** Solo lleva `{type:'logout'}`: el token nunca viaja entre pestañas. */
const AUTH_CHANNEL = 'gestion-taller-auth'

const isTvPath = () => window.location.pathname.startsWith('/tv/')
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function openAuthChannel(): BroadcastChannel | null {
  return typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(AUTH_CHANNEL)
}

function expiresSoon(token: string, now = Date.now()) {
  const exp = decodeJwtPayload(token)?.exp
  return typeof exp === 'number' && Number.isFinite(exp) && exp * 1000 - now < RENEW_BEFORE_EXPIRY_MS
}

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

/**
 * Cerrar sesión: sin borradores del usuario y sin poder crear otros hasta el siguiente login (T-0080).
 * El usuario sale de `me` o, si aún no está (o ya se borró), del token en memoria (`sub`, `tenantId`).
 */
function discardDraftsOnLogout(user: Pick<CurrentUser, 'tenantId' | 'userId'> | null | undefined) {
  blockDraftWrites()
  const claims = user ? null : decodeJwtPayload(getAccessToken())
  const tenantId = user?.tenantId ?? (typeof claims?.tenantId === 'string' ? claims.tenantId : undefined)
  const userId = user?.userId ?? (typeof claims?.sub === 'string' ? claims.sub : undefined)
  if (tenantId && userId) clearUserDrafts(tenantId, userId)
  purgeExpiredDrafts()
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const token = useSyncExternalStore(subscribeAccessToken, getAccessToken, getAccessToken)
  // Sin token al arrancar (recarga, otra pestaña, PWA recién abierta) se intenta renovar con la
  // cookie antes de mandar al login. La TV no usa la sesión.
  const [booting, setBooting] = useState(() => !getAccessToken() && !isTvPath())
  const [channel] = useState(openAuthChannel)

  const meQuery = useQuery({
    queryKey: queryKeys.me,
    queryFn: () => getMeRequest(),
    enabled: Boolean(token),
    retry: false,
  })

  useEffect(() => {
    if (!booting) return
    let cancelled = false
    void (async () => {
      for (let attempt = 0; attempt <= BOOT_MAX_RETRIES && !cancelled; attempt += 1) {
        const result = await refreshSession()
        if (cancelled || result.status !== 'transient') break
        if (attempt === BOOT_MAX_RETRIES) break
        const wait = Math.min(Math.max((result.retryAfter ?? 0) * 1000, BOOT_RETRY_BASE_MS * (attempt + 1)), BOOT_RETRY_MAX_MS)
        await sleep(wait)
      }
      // `ok` ya dejó el token en memoria; `unauthorized` o reintentos agotados: al login, sin aviso.
      if (!cancelled) setBooting(false)
    })()
    return () => {
      cancelled = true
    }
  }, [booting])

  // Al entrar (login o arranque con la cookie): fuera los borradores caducados y los de otros talleres (T-0080).
  const signedInTenant = meQuery.data?.user?.tenantId
  useEffect(() => {
    if (signedInTenant) purgeDraftsOnSignIn(signedInTenant)
  }, [signedInTenant])

  // Sesión caducada (T-0056): un 401 con sesión cuya renovación falló. El token ya está borrado;
  // `RequireAuth` guarda la ruta y lleva al login. La suscripción push se queda (D-366).
  useEffect(() => {
    const unsubscribe = onSessionExpired(() => {
      queryClient.clear()
      void closeShownNotifications()
      // Los borradores se conservan: es cuando más falta hacen (T-0080).
    })

    // Otra pestaña cerró la sesión: esta tampoco la tiene ya (sin aviso de caducada).
    const onChannel = (event: MessageEvent) => {
      if ((event.data as { type?: unknown } | null)?.type !== 'logout') return
      discardDraftsOnLogout(queryClient.getQueryData<MeResponse>(queryKeys.me)?.user)
      if (getAccessToken()) queryClient.clear()
      clearAccessToken()
    }
    channel?.addEventListener('message', onChannel)

    // Al volver a la pestaña o a la PWA se renueva si el token está a punto de caducar (o ya caducó).
    const onVisibility = () => {
      if (document.visibilityState !== 'visible' || isTvPath()) return
      const stored = getAccessToken()
      if (!stored || !expiresSoon(stored)) return
      void refreshSession().then((result) => {
        if (result.status === 'unauthorized') expireSession(stored)
      })
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      unsubscribe()
      channel?.removeEventListener('message', onChannel)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [channel, queryClient])

  const value = useMemo<AuthContextValue>(
    () => ({
      token,
      user: meQuery.data?.user ?? null,
      isAuthenticated: Boolean(token && meQuery.data?.user),
      isChecking: booting || (Boolean(token) && meQuery.isLoading),
      login: async (payload: LoginDto) => {
        const response = await loginRequest(payload)
        clearSessionExpiredNotice()
        setAccessToken(response.access_token)
        unblockDraftWrites()
        // El token ya está en memoria y `me` aún no se pidió (estaba deshabilitada): se carga aquí
        // para que el login no termine antes de saber quién es.
        await queryClient
          .fetchQuery({ queryKey: queryKeys.me, queryFn: () => getMeRequest(), staleTime: 0 })
          .catch(() => undefined)
      },
      logout: async () => {
        // Los borradores se borran lo primero, antes de cualquier espera: si el cierre se corta (se cierra
        // la ventana, iOS mata la PWA) o la sesión caduca mientras, no quedan en el equipo (T-0080).
        discardDraftsOnLogout(queryClient.getQueryData<MeResponse>(queryKeys.me)?.user)
        // §6.7 y D-263: antes de borrar el token, que el DELETE del push lo necesita. Si falla, se cierra igual.
        await Promise.race([
          cleanupPushOnLogout().catch(() => undefined),
          new Promise((resolve) => setTimeout(resolve, PUSH_CLEANUP_MAX_MS)),
        ])
        // Revoca el refresh en el servidor y borra la cookie, con el lock de la renovación (SEC-50).
        // Si falla (red, 429), se reintenta una vez; después se cierra igual en este dispositivo.
        await withSessionLock(async () => {
          try {
            await logoutRequest()
          } catch {
            await sleep(LOGOUT_RETRY_MS)
            await logoutRequest().catch(() => undefined)
          }
        })
        forgetAfterLoginOnLogout()
        clearSessionExpiredNotice()
        clearAccessToken()
        queryClient.clear()
        channel?.postMessage({ type: 'logout' })
      },
    }),
    [booting, channel, meQuery.data?.user, meQuery.isLoading, queryClient, token],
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
