import { Phone, Mail } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Supplier } from '@/features/suppliers/model/types'
import { EmptyState } from '@/shared/ui/states'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'

export function SuppliersList({
  items,
  canWrite,
  onCreate,
}: {
  items: Supplier[]
  canWrite: boolean
  onCreate: () => void
}) {
  const isMobile = useIsMobile()

  if (items.length === 0) {
    return (
      <EmptyState
        title="Sin proveedores"
        subtitle="Crea el primer proveedor para centralizar compras y albaranes."
        action={canWrite ? <Button onClick={onCreate}>Nuevo proveedor</Button> : undefined}
      />
    )
  }

  if (isMobile) {
    return (
      <div className="space-y-2">
        {canWrite ? <Button onClick={onCreate}>Nuevo proveedor</Button> : null}
        {items.map((item) => (
          <div
            key={item.id}
            className="rounded-lg border bg-card p-3 active:bg-muted/30"
          >
            <div className="flex items-start justify-between">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="truncate text-sm font-medium">{item.name}</p>
                  <span
                    className={
                      item.isActive
                        ? 'inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700'
                        : 'inline-flex rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground'
                    }
                  >
                    {item.isActive ? 'Activo' : 'Inactivo'}
                  </span>
                </div>
                {item.taxId ? (
                  <p className="mt-0.5 text-xs text-muted-foreground">{item.taxId}</p>
                ) : null}
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                  {item.phone ? (
                    <span className="flex items-center gap-1"><Phone className="h-3 w-3" />{item.phone}</span>
                  ) : null}
                  {item.email ? (
                    <span className="flex items-center gap-1"><Mail className="h-3 w-3" />{item.email}</span>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {canWrite ? <Button onClick={onCreate}>Nuevo proveedor</Button> : null}
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full min-w-[960px] text-sm">
          <thead className="bg-muted/40 text-left">
            <tr>
              <th className="px-3 py-2">Proveedor</th>
              <th className="px-3 py-2">NIF</th>
              <th className="px-3 py-2">Contacto</th>
              <th className="px-3 py-2">Email</th>
              <th className="px-3 py-2">Telefono</th>
              <th className="px-3 py-2">Estado</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id} className="border-t">
                <td className="px-3 py-2 font-medium">{item.name}</td>
                <td className="px-3 py-2">{item.taxId}</td>
                <td className="px-3 py-2">{item.contactName || '-'}</td>
                <td className="px-3 py-2">{item.email || '-'}</td>
                <td className="px-3 py-2">{item.phone || '-'}</td>
                <td className="px-3 py-2">
                  <span
                    className={
                      item.isActive
                        ? 'inline-flex rounded-full bg-emerald-100 px-2 py-1 text-xs font-medium text-emerald-700'
                        : 'inline-flex rounded-full bg-slate-200 px-2 py-1 text-xs font-medium text-slate-700'
                    }
                  >
                    {item.isActive ? 'Activo' : 'Inactivo'}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
