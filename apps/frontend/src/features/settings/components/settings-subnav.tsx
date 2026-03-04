import { NavLink } from 'react-router-dom'
import { cn } from '@/lib/utils'

const items = [
  { to: '/settings/agenda', label: 'Agenda' },
  { to: '/settings/inspection-templates', label: 'Inspecciones' },
  { to: '/settings/service-templates', label: 'Servicios predeterminados' },
  { to: '/settings/inventory-categories', label: 'Categorías inventario' },
  { to: '/settings/inventory-configuration', label: 'Configuración inventario' },
]

export function SettingsSubnav() {
  return (
    <nav className="space-y-1">
      {items.map((item) => (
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
