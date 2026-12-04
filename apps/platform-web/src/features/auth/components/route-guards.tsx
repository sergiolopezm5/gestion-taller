import type { ReactNode } from 'react'
import { Navigate, Outlet } from 'react-router-dom'
import { useSession } from '@/features/auth/hooks/use-session'
import type { TeamRole } from '@/features/auth/model/types'
import { ErrorState, LoadingState } from '@/shared/ui/states'

/**
 * Guard de UX: la autorización real vive en la API. Sin sesión completa lleva a /login.
 */
export function RequireSession({ children }: { children?: ReactNode }) {
  const session = useSession()

  if (session.isPending) {
    return (
      <div className="p-4">
        <LoadingState label="Comprobando tu sesión…" />
      </div>
    )
  }
  if (session.isError) {
    return (
      <div className="p-4">
        <ErrorState message="No se ha podido comprobar tu sesión. Recarga la página para reintentarlo." />
      </div>
    )
  }
  if (!session.data) return <Navigate to="/login" replace />

  return children ?? <Outlet />
}

export function RequireRole({ roles, children }: { roles: TeamRole[]; children: ReactNode }) {
  const session = useSession()
  const role = session.data?.role
  if (!role || !roles.includes(role)) return <Navigate to="/" replace />
  return children
}
