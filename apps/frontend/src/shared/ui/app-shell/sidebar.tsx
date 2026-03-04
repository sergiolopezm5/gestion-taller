import type { LucideIcon } from 'lucide-react'
import {
  Car,
  CalendarDays,
  Boxes,
  ClipboardList,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Users,
  Warehouse,
  Wrench,
} from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'
import type { UserRole } from '@/features/auth/model/types'

type NavItem = {
  to: string
  label: string
  icon: LucideIcon
  adminOnly?: boolean
}

export const APP_NAV_ITEMS: NavItem[] = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/workflow', label: 'Workflow', icon: ClipboardList },
  { to: '/schedule', label: 'Agenda', icon: CalendarDays },
  { to: '/customers', label: 'Clientes', icon: Users },
  { to: '/vehicles', label: 'Vehículos', icon: Car },
  { to: '/inventory', label: 'Inventario', icon: Boxes },
  { to: '/suppliers', label: 'Proveedores', icon: Warehouse, adminOnly: true },
]

const SETTINGS_NAV_ITEM: NavItem = {
  to: '/settings',
  label: 'Settings',
  icon: Settings,
}

function Brand({ collapsed }: { collapsed: boolean }) {
  return (
    <div className={cn('flex h-14 items-center border-b px-4', collapsed ? 'justify-center px-0' : 'justify-start')}>
      <div className="grid h-9 w-9 place-items-center rounded-lg bg-primary text-primary-foreground shadow-sm">
        <Wrench className="h-5 w-5" />
      </div>
      {!collapsed ? <span className="ml-3 text-sm font-semibold tracking-tight">Gestión Taller</span> : null}
    </div>
  )
}

function NavItems({
  collapsed,
  onNavigate,
  userRole,
}: {
  collapsed: boolean
  onNavigate?: () => void
  userRole?: UserRole
}) {
  const isAdmin = userRole === 'ADMIN'

  return (
    <nav className="flex-1 space-y-1 p-2">
      {APP_NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin).map((item) => {
        const Icon = item.icon

        return (
          <NavLink
            key={item.to}
            to={item.to}
            onClick={onNavigate}
            className={({ isActive }: { isActive: boolean }) =>
              cn(
                'group flex h-10 items-center rounded-md px-3 text-sm font-medium transition-colors',
                collapsed ? 'justify-center px-0' : 'gap-3',
                isActive ? 'bg-primary text-primary-foreground' : 'text-slate-700 hover:bg-slate-100',
              )
            }
            title={collapsed ? item.label : undefined}
          >
            <Icon className="h-4 w-4 shrink-0" />
            {!collapsed ? <span className="truncate">{item.label}</span> : null}
          </NavLink>
        )
      })}
    </nav>
  )
}

function SettingsNavItem({
  collapsed,
  onNavigate,
}: {
  collapsed: boolean
  onNavigate?: () => void
}) {
  const Icon = SETTINGS_NAV_ITEM.icon

  return (
    <NavLink
      to={SETTINGS_NAV_ITEM.to}
      onClick={onNavigate}
      className={({ isActive }: { isActive: boolean }) =>
        cn(
          'group flex h-10 items-center rounded-md px-3 text-sm font-medium transition-colors',
          collapsed ? 'justify-center px-0' : 'gap-3',
          isActive ? 'bg-primary text-primary-foreground' : 'text-slate-700 hover:bg-slate-100',
        )
      }
      title={collapsed ? SETTINGS_NAV_ITEM.label : undefined}
    >
      <Icon className="h-4 w-4 shrink-0" />
      {!collapsed ? <span className="truncate">{SETTINGS_NAV_ITEM.label}</span> : null}
    </NavLink>
  )
}

export function DesktopSidebar({
  collapsed,
  onToggle,
  userRole,
}: {
  collapsed: boolean
  onToggle: () => void
  userRole?: UserRole
}) {
  const isAdmin = userRole === 'ADMIN'

  return (
    <aside
      className={cn(
        'fixed inset-y-0 left-0 z-30 hidden border-r bg-card/95 backdrop-blur md:flex md:flex-col',
        'transition-[width] duration-300 ease-in-out',
        collapsed ? 'w-[72px]' : 'w-[248px]',
      )}
    >
      <Brand collapsed={collapsed} />
      <NavItems collapsed={collapsed} userRole={userRole} />
      <div className={cn('border-t p-2 space-y-1', collapsed ? 'flex flex-col items-center' : '')}>
        {isAdmin ? <SettingsNavItem collapsed={collapsed} /> : null}
        <Button
          variant="ghost"
          size={collapsed ? 'icon' : 'sm'}
          onClick={onToggle}
          className={cn(collapsed ? '' : 'w-full justify-start gap-3')}
        >
          {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          {!collapsed ? 'Colapsar menú' : null}
        </Button>
      </div>
    </aside>
  )
}

export function MobileSidebar({
  open,
  onOpenChange,
  userRole,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  userRole?: UserRole
}) {
  const isAdmin = userRole === 'ADMIN'

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="left" className="w-[248px] p-0">
        <SheetHeader className="sr-only">
          <SheetTitle>Navegación principal</SheetTitle>
          <SheetDescription>Selecciona una sección del sistema.</SheetDescription>
        </SheetHeader>
        <div className="flex h-full flex-col">
          <Brand collapsed={false} />
          <NavItems collapsed={false} onNavigate={() => onOpenChange(false)} userRole={userRole} />
          <div className="border-t p-2">{isAdmin ? <SettingsNavItem collapsed={false} onNavigate={() => onOpenChange(false)} /> : null}</div>
        </div>
      </SheetContent>
    </Sheet>
  )
}
