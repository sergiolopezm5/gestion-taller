import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { LogOut } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { logout, logoutAll } from '@/features/auth/api/auth-api'
import { ReauthProvider } from '@/features/auth/components/reauth-provider'
import { useSession } from '@/features/auth/hooks/use-session'
import { ROLE_LABEL, type TeamRole } from '@/features/auth/model/types'
import { cn } from '@/lib/utils'
import { getErrorMessage } from '@/shared/api/http-client'
import { useAppAlert } from '@/shared/ui/use-app-alert'

const NAV_ITEMS: { to: string; label: string; end?: boolean; roles?: TeamRole[] }[] = [
  { to: '/', label: 'Inicio', end: true },
  { to: '/clientes', label: 'Clientes' },
  { to: '/instancias', label: 'Instancias' },
  { to: '/planes', label: 'Planes' },
  { to: '/equipo', label: 'Equipo', roles: ['OWNER'] },
  { to: '/auditoria', label: 'Auditoría' },
]

export function AppShell() {
  const session = useSession()
  const user = session.data
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { confirm, alert } = useAppAlert()

  const leave = () => {
    queryClient.clear()
    navigate('/login', { replace: true })
  }

  const logoutMutation = useMutation({ mutationFn: logout, onSuccess: leave })
  const logoutAllMutation = useMutation({ mutationFn: logoutAll, onSuccess: leave })

  const onLogoutAll = async () => {
    const accepted = await confirm({
      tone: 'warning',
      title: 'Cerrar todas tus sesiones',
      description: 'Se cerrará tu sesión en todos los dispositivos, también en este.',
      confirmAction: { label: 'Cerrar todas las sesiones', variant: 'destructive' },
    })
    if (!accepted) return
    try {
      await logoutAllMutation.mutateAsync()
    } catch (error) {
      await alert({ tone: 'danger', title: 'No se han cerrado las sesiones', description: getErrorMessage(error) })
    }
  }

  const visibleItems = NAV_ITEMS.filter((item) => !item.roles || (user && item.roles.includes(user.role)))

  return (
    <ReauthProvider>
      <div className="min-h-screen bg-background">
        <header className="border-b bg-sidebar">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2 lg:px-4">
            <span className="text-sm font-semibold">Plataforma</span>
            <nav aria-label="Principal" className="flex flex-1 flex-wrap items-center gap-1">
              {visibleItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cn(
                      'inline-flex h-11 items-center rounded-control px-3 text-sm font-medium transition-colors lg:h-[30px]',
                      isActive
                        ? 'bg-accent text-accent-foreground'
                        : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
                    )
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>
            {user ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm">{user.name}</span>
                <Badge variant="secondary">{ROLE_LABEL[user.role]}</Badge>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={logoutMutation.isPending}
                  onClick={() => logoutMutation.mutate()}
                >
                  <LogOut />
                  Cerrar sesión
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => void onLogoutAll()}>
                  Cerrar todas mis sesiones
                </Button>
              </div>
            ) : null}
          </div>
        </header>
        <main>
          <Outlet />
        </main>
      </div>
    </ReauthProvider>
  )
}
