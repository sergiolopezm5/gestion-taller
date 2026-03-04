import { NavLink } from 'react-router-dom'
import { cn } from '@/lib/utils'

const items = [
  { to: '/suppliers/list', label: 'Proveedores' },
  { to: '/suppliers/new', label: 'Nuevo proveedor' },
  { to: '/suppliers/purchase-orders', label: 'Compras' },
  { to: '/suppliers/goods-receipts', label: 'Recepciones' },
  { to: '/suppliers/invoices', label: 'Facturas' },
]

export function SuppliersSubnav() {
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
