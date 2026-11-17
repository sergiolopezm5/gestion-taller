import { NavLink } from 'react-router-dom'
import { SUPPLIERS_NAV_ITEMS } from '@/shared/ui/app-shell/navigation'
import { cn } from '@/lib/utils'

export function SuppliersSubnav() {
  return (
    <nav className="flex gap-1 lg:block lg:space-y-1">
      {SUPPLIERS_NAV_ITEMS.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          className={({ isActive }) =>
            cn(
              'flex min-h-11 shrink-0 items-center rounded-control px-3 text-sm font-medium transition-colors lg:min-h-[30px]',
              isActive ? 'bg-muted text-foreground' : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
            )
          }
        >
          {item.label}
        </NavLink>
      ))}
    </nav>
  )
}
