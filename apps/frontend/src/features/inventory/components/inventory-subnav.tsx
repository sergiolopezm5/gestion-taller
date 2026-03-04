import { NavLink } from 'react-router-dom'
import { useAuth } from '@/features/auth/model/auth-store'
import { cn } from '@/lib/utils'

const baseItems: Array<{ to: string; label: string; adminOnly?: boolean }> = [
  { to: '/inventory/materials', label: 'Materiales' },
  { to: '/inventory/tires', label: 'Neumáticos' },
  { to: '/inventory/low-stock', label: 'Stock bajo' },
  { to: '/settings/inventory-categories', label: 'Categorías', adminOnly: true },
  { to: '/suppliers/list', label: 'Proveedores', adminOnly: true },
]

export function InventorySubnav() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'ADMIN'

  return (
    <nav className="space-y-1">
      {baseItems
        .filter((item) => !item.adminOnly || isAdmin)
        .map((item) => (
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
