import type { LucideIcon } from 'lucide-react'
import { Car, ClipboardList, LayoutDashboard, PanelLeftClose, PanelLeftOpen, Users, Wrench } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'

type NavItem = {
  to: string
  label: string
  icon: LucideIcon
}

export const APP_NAV_ITEMS: NavItem[] = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/customers', label: 'Clientes', icon: Users },
  { to: '/vehicles', label: 'Vehículos', icon: Car },
  { to: '/work-orders', label: 'Órdenes de trabajo', icon: ClipboardList },
]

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

function NavItems({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  return (
    <nav className="flex-1 space-y-1 p-2">
      {APP_NAV_ITEMS.map((item) => {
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

export function DesktopSidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  return (
    <aside
      className={cn(
        'fixed inset-y-0 left-0 z-30 hidden border-r bg-card/95 backdrop-blur md:flex md:flex-col',
        'transition-[width] duration-300 ease-in-out',
        collapsed ? 'w-[72px]' : 'w-[248px]',
      )}
    >
      <Brand collapsed={collapsed} />
      <NavItems collapsed={collapsed} />
      <div className={cn('border-t p-2', collapsed ? 'flex justify-center' : '')}>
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

export function MobileSidebar({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="left" className="w-[248px] p-0">
        <SheetHeader className="sr-only">
          <SheetTitle>Navegación principal</SheetTitle>
          <SheetDescription>Selecciona una sección del sistema.</SheetDescription>
        </SheetHeader>
        <div className="flex h-full flex-col">
          <Brand collapsed={false} />
          <NavItems collapsed={false} onNavigate={() => onOpenChange(false)} />
        </div>
      </SheetContent>
    </Sheet>
  )
}
