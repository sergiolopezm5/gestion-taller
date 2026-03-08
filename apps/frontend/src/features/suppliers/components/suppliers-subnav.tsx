import { NavLink } from 'react-router-dom'
import { SUPPLIERS_NAV_ITEMS } from '@/shared/ui/app-shell/navigation'
import { cn } from '@/lib/utils'

export function SuppliersSubnav() {
  return (
    <nav className="space-y-1">
      {SUPPLIERS_NAV_ITEMS.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          className={({ isActive }) =>
            cn(
              'block rounded-lg px-3 py-2 text-sm font-medium transition-colors',
              isActive ? 'bg-primary text-primary-foreground' : 'text-slate-700 hover:bg-slate-100',
            )
          }
        >
          {item.label}
        </NavLink>
      ))}
    </nav>
  )
}
