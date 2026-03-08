import { NavLink } from 'react-router-dom'
import { SETTINGS_NAV_GROUPS } from '@/shared/ui/app-shell/navigation'
import { cn } from '@/lib/utils'

export function SettingsSubnav() {
  return (
    <nav className="space-y-6 p-4 md:p-5">
      {SETTINGS_NAV_GROUPS.map((group) => (
        <section key={group.title} className="space-y-2">
          <p className="px-3 text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">{group.title}</p>
          <div className="space-y-1">
            {group.items.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    'block rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                    isActive ? 'bg-slate-100 text-slate-900' : 'text-slate-700 hover:bg-slate-50',
                  )
                }
              >
                {item.label}
              </NavLink>
            ))}
          </div>
        </section>
      ))}
    </nav>
  )
}
