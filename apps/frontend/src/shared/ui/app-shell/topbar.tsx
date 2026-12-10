import { BellRing, ChevronLeft, Download, LogOut, Menu } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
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
import { useAssistantEnabled } from '@/features/assistant/hooks/use-assistant'
import { CreateActionButton } from '@/shared/ui/app-shell/create-action-button'
import { getRouteMeta } from '@/shared/config/app-route-meta'
import { useInstallApp } from '@/shared/ui/install-app'
import {
  useCanGoBackWithinApp,
  useRegisteredMobileDetailTitle,
} from '@/shared/ui/app-shell/mobile-detail-topbar'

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
  const navigate = useNavigate()
  const initials = getAvatarInitials(user, token)
  const routeMeta = getRouteMeta(pathname)
  const detailTitle = useRegisteredMobileDetailTitle(pathname)
  const title = detailTitle ?? routeMeta.title
  const canGoBackWithinApp = useCanGoBackWithinApp()
  const assistantEnabled = useAssistantEnabled()
  const installApp = useInstallApp()
  const canInstall = installApp.mode === 'prompt' || installApp.mode === 'ios-steps'

  const goBack = () => {
    if (canGoBackWithinApp) {
      navigate(-1)
      return
    }
    navigate(routeMeta.detailFallback ?? '/dashboard', { replace: true })
  }

  return (
    <header className="mobile-safe-top safe-x sticky top-0 z-20 shrink-0 border-b bg-background/95 backdrop-blur">
      <div className="flex h-14 items-center justify-between gap-3 px-3 lg:h-[62px] lg:px-4">
        <div className="flex min-w-0 items-center gap-2">
          {/* En detalle, la flecha de volver también en escritorio (D-315). */}
          <Button
            variant="ghost"
            size="icon"
            className={routeMeta.isDetail ? undefined : 'lg:hidden'}
            onClick={routeMeta.isDetail ? goBack : onOpenMobileMenu}
          >
            {routeMeta.isDetail ? (
              <ChevronLeft className="h-5 w-5" />
            ) : (
              <Menu className="h-5 w-5" />
            )}
            <span className="sr-only">
              {routeMeta.isDetail ? 'Volver' : 'Abrir menú'}
            </span>
          </Button>

          <div className="min-w-0">
            <h1 className="truncate text-base font-semibold text-foreground lg:text-[17px]">
              <span className="lg:hidden">{title}</span>
              <span className="hidden items-center gap-1.5 lg:flex">
                {routeMeta.section ? (
                  <>
                    <span className="font-normal text-muted-foreground">{routeMeta.section}</span>
                    <span className="font-normal text-muted-foreground/60" aria-hidden="true">/</span>
                  </>
                ) : null}
                <span>{title}</span>
              </span>
            </h1>
            {/*<p className="truncate text-xs text-muted-foreground">Tenant: {user?.tenantId ?? '-'}</p>*/}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {assistantEnabled ? (
            <div className="md:hidden">
              <CreateActionButton userRole={user?.role} menuSide="bottom" className="h-10 w-10" />
            </div>
          ) : null}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className="h-11 rounded-full px-1 lg:h-9">
                <div className="grid h-9 w-9 place-items-center rounded-full bg-amber-300 text-xs font-semibold text-foreground lg:h-8 lg:w-8">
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
              <DropdownMenuItem onClick={() => navigate('/cuenta/app')} className="cursor-pointer">
                <BellRing className="mr-2 h-4 w-4" />
                App y avisos
              </DropdownMenuItem>
              {canInstall ? (
                <DropdownMenuItem onClick={() => void installApp.install()} className="cursor-pointer">
                  <Download className="mr-2 h-4 w-4" />
                  Instalar app
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem onClick={onLogout} className="cursor-pointer">
                <LogOut className="mr-2 h-4 w-4" />
                Cerrar sesión
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {installApp.dialog}
    </header>
  )
}
