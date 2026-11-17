import { useMemo } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  CalendarDays,
  ClipboardList,
  LayoutDashboard,
  Menu,
  Plus,
  Timer,
} from 'lucide-react'
import type { UserRole } from '@/features/auth/model/types'
import { hasRequiredRole } from '@/features/auth/lib/permissions'
import {
  CREATE_ACTIONS,
  GLOBAL_CREATE_ACTIONS,
  canUseCreateIntent,
  type CreateActionRequest,
} from '@/shared/config/create-actions'
import { getRouteMeta } from '@/shared/config/app-route-meta'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useRegisteredMobileCreateActions } from '@/shared/ui/app-shell/mobile-create-actions'
import { cn } from '@/lib/utils'
import { RunningTimerIcon } from '@/features/timeEntries/components/running-timer-icon'

type BottomNavItem = {
  to: string
  label: string
  icon: React.ComponentType<{ className?: string }>
  requiredRoles?: UserRole[]
  isMore?: boolean
}

const BOTTOM_NAV_ITEMS: BottomNavItem[] = [
  { to: '/dashboard', label: 'Inicio', icon: LayoutDashboard },
  {
    to: '/schedule',
    label: 'Agenda',
    icon: CalendarDays,
    requiredRoles: ['SUPERADMIN', 'ADMIN', 'RECEPTIONIST', 'ADMINISTRATION', 'MECHANIC'],
  },
  {
    to: '/workflow',
    label: 'Workflow',
    icon: ClipboardList,
    requiredRoles: ['SUPERADMIN', 'ADMIN', 'RECEPTIONIST', 'ADMINISTRATION', 'MECHANIC'],
  },
  {
    to: '/time-tracking',
    label: 'Ticajes',
    icon: Timer,
    requiredRoles: ['SUPERADMIN', 'ADMIN', 'RECEPTIONIST', 'ADMINISTRATION', 'MECHANIC'],
  },
  { to: '', label: 'Más', icon: Menu, isMore: true },
]

export function MobileBottomNav({
  userRole,
  onOpenMenu,
  hasActiveTimer,
}: {
  userRole?: UserRole
  onOpenMenu: () => void
  hasActiveTimer?: boolean
}) {
  const location = useLocation()
  const navigate = useNavigate()
  const registeredActions = useRegisteredMobileCreateActions()

  const items = BOTTOM_NAV_ITEMS.filter(
    (item) => !item.isMore && (!item.requiredRoles || hasRequiredRole(userRole, item.requiredRoles)),
  )
  const splitIndex = Math.ceil(items.length / 2)
  const leftItems = items.slice(0, splitIndex)
  const rightItems = items.slice(splitIndex)

  const createActions = useMemo(() => {
    const routeIntent = getRouteMeta(location.pathname).createIntent
    const candidates: CreateActionRequest[] =
      registeredActions ??
      (routeIntent ? [{ intent: routeIntent }] : GLOBAL_CREATE_ACTIONS)

    return candidates.filter((action) => canUseCreateIntent(action.intent, userRole))
  }, [location.pathname, registeredActions, userRole])

  const openCreateAction = (action: CreateActionRequest) => {
    const definition = CREATE_ACTIONS[action.intent]
    const params =
      definition.path === location.pathname
        ? new URLSearchParams(location.search)
        : new URLSearchParams()
    params.set('create', action.intent)
    Object.entries(action.prefill ?? {}).forEach(([key, value]) => params.set(key, value))
    navigate(`${definition.path}?${params.toString()}`)
  }

  const createButton = (
    <button
      type="button"
      onClick={() => {
        if (createActions.length === 1) openCreateAction(createActions[0])
        else if (createActions.length === 0) onOpenMenu()
      }}
      className="mx-1 my-1.5 grid h-11 w-11 shrink-0 place-items-center rounded-control bg-cta text-cta-foreground shadow-card transition-transform active:scale-95"
      aria-label={
        createActions.length === 1
          ? CREATE_ACTIONS[createActions[0].intent].label
          : createActions.length === 0
            ? 'Abrir menú'
            : 'Abrir acciones de creación'
      }
    >
      {createActions.length === 0 ? <Menu className="h-5 w-5" /> : <Plus className="h-6 w-6" />}
    </button>
  )

  const renderItems = (navigationItems: BottomNavItem[]) =>
    navigationItems.map((item) => {
      const isActive = location.pathname.startsWith(item.to)
      const Icon = item.icon
      const showRunningTimer = item.to === '/time-tracking' && hasActiveTimer

      return (
        <button
          key={item.label}
          type="button"
          onClick={() => navigate(item.to)}
          className={cn(
            'flex min-w-0 flex-1 touch-manipulation flex-col items-center justify-center gap-0.5 rounded-md px-0.5 text-[10px] font-medium transition-colors active:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
            isActive ? 'text-info' : 'text-muted-foreground',
          )}
          aria-current={isActive ? 'page' : undefined}
        >
          {showRunningTimer ? (
            <RunningTimerIcon
              className={cn('h-5 w-5', isActive && 'text-info')}
              monochrome={isActive}
            />
          ) : (
            <Icon className={cn('h-5 w-5', isActive && 'text-info')} />
          )}
          <span className="max-w-full truncate">{item.label}</span>
        </button>
      )
    })

  return (
    <nav className="mobile-bottom-nav fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 backdrop-blur md:hidden">
      <div className="flex h-14 items-stretch px-1">
        <div className="flex min-w-0 flex-1 items-stretch">{renderItems(leftItems)}</div>

        {createActions.length <= 1 ? (
          createButton
        ) : (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>{createButton}</DropdownMenuTrigger>
            <DropdownMenuContent side="top" align="end" className="mb-2 w-56">
              {createActions.length === 0 ? (
                <DropdownMenuItem disabled>No hay acciones disponibles</DropdownMenuItem>
              ) : createActions.map((action) => {
                const definition = CREATE_ACTIONS[action.intent]
                const Icon = definition.icon
                return (
                  <DropdownMenuItem
                    key={`${action.intent}-${JSON.stringify(action.prefill ?? {})}`}
                    onSelect={() => openCreateAction(action)}
                  >
                    <Icon className="mr-2 h-4 w-4" />
                    {definition.label}
                  </DropdownMenuItem>
                )
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        <div className="flex min-w-0 flex-1 items-stretch">{renderItems(rightItems)}</div>
      </div>
    </nav>
  )
}
