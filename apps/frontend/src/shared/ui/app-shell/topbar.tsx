import { LogOut, Menu } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { CurrentUser } from '@/features/auth/model/types'

function decodeJwtPayload(token: string | null): Record<string, unknown> | null {
  if (!token) return null

  const parts = token.split('.')
  if (parts.length < 2) return null

  try {
    const payload = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const decoded = JSON.parse(atob(payload)) as Record<string, unknown>
    return decoded
  } catch {
    return null
  }
}

function getAvatarInitials(user: CurrentUser | null, token: string | null) {
  const payload = decodeJwtPayload(token)
  const tokenEmail = typeof payload?.email === 'string' ? payload.email : ''
  const base = tokenEmail || user?.userId || 'usuario'

  const source = base.includes('@') ? base.split('@')[0] : base
  const pieces = source.split(/[\s._-]+/).filter(Boolean)

  if (pieces.length >= 2) {
    return `${pieces[0][0]}${pieces[1][0]}`.toUpperCase()
  }

  return source.slice(0, 2).toUpperCase()
}

function getPageTitle(pathname: string) {
  if (pathname.startsWith('/customers')) return 'Clientes'
  if (pathname.startsWith('/vehicles')) return 'Vehículos'
  if (pathname.startsWith('/work-orders/')) return 'Detalle de orden'
  if (pathname.startsWith('/work-orders')) return 'Órdenes de trabajo'
  if (pathname.startsWith('/workflow')) return 'Workflow'
  if (pathname.startsWith('/inventory')) return 'Inventario'
  if (pathname.startsWith('/suppliers')) return 'Proveedores'
  if (pathname.startsWith('/settings')) return 'Settings'
  if (pathname.startsWith('/schedule')) return 'Agenda'
  return 'Dashboard'
}

export function Topbar({
  pathname,
  token,
  user,
  onOpenMobileMenu,
  onLogout,
}: {
  pathname: string
  token: string | null
  user: CurrentUser | null
  onOpenMobileMenu: () => void
  onLogout: () => void
}) {
  const initials = getAvatarInitials(user, token)

  return (
    <header className="sticky top-0 z-20 border-b bg-background/95 backdrop-blur">
      <div className="flex h-12 items-center justify-between gap-3 px-4 md:h-16 md:px-6">
        <div className="flex min-w-0 items-center gap-2">
          <Button variant="ghost" size="icon" className="md:hidden" onClick={onOpenMobileMenu}>
            <Menu className="h-5 w-5" />
            <span className="sr-only">Abrir menú</span>
          </Button>

          <div className="min-w-0">
            <h1 className="truncate text-base font-semibold text-foreground md:text-lg">{getPageTitle(pathname)}</h1>
            {/*<p className="truncate text-xs text-muted-foreground">Tenant: {user?.tenantId ?? '-'}</p>*/}
          </div>
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="h-10 rounded-full px-1">
              <div className="grid h-9 w-9 place-items-center rounded-full bg-amber-300 text-xs font-semibold text-foreground">
                {initials}
              </div>
              <span className="sr-only">Abrir menú de usuario</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel>
              <p className="text-sm">Usuario conectado</p>
              <p className="text-xs font-normal text-muted-foreground">{user?.role ?? 'SIN_ROL'}</p>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onLogout} className="cursor-pointer">
              <LogOut className="mr-2 h-4 w-4" />
              Cerrar sesión
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}
