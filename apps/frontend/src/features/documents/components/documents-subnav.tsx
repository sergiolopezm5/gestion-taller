import { NavLink } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { DOCUMENTS_NAV_ITEMS } from '@/shared/ui/app-shell/navigation'

export function DocumentsSubnav() {
  return (
    <nav className="flex gap-1 lg:block lg:space-y-1">
      {DOCUMENTS_NAV_ITEMS.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          className={({ isActive }) =>
            cn(
              'flex min-h-11 shrink-0 items-center rounded-control px-3 text-sm font-medium transition-colors lg:min-h-[30px]',
              isActive
                ? 'bg-muted text-foreground'
                : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
            )
          }
        >
          {item.label}
        </NavLink>
      ))}
    </nav>
  )
}
