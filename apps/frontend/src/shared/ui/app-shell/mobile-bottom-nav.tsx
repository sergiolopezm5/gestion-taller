import { useLocation, useNavigate } from 'react-router-dom'
import {
  CalendarDays,
  ClipboardList,
  LayoutDashboard,
  Menu,
  Timer,
} from 'lucide-react'
import type { UserRole } from '@/features/auth/model/types'
import { hasRequiredRole } from '@/features/auth/lib/permissions'
import { AssistantBarButton } from '@/features/assistant/components/assistant-mic-button'
import { useAssistantEnabled } from '@/features/assistant/hooks/use-assistant'
import { CreateActionButton } from '@/shared/ui/app-shell/create-action-button'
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
    label: 'Fichajes',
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
  const assistantEnabled = useAssistantEnabled()

  const items = BOTTOM_NAV_ITEMS.filter(
    (item) => !item.isMore && (!item.requiredRoles || hasRequiredRole(userRole, item.requiredRoles)),
  )
  const splitIndex = Math.ceil(items.length / 2)
  const leftItems = items.slice(0, splitIndex)
  const rightItems = items.slice(splitIndex)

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

        {assistantEnabled ? (
          <AssistantBarButton />
        ) : (
          <CreateActionButton userRole={userRole} onOpenMenu={onOpenMenu} className="mx-1 my-1.5 h-11 w-11" />
        )}

        <div className="flex min-w-0 flex-1 items-stretch">{renderItems(rightItems)}</div>
      </div>
    </nav>
  )
}
