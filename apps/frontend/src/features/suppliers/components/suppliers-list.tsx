import { Phone, Mail } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Supplier } from '@/features/suppliers/model/types'
import { EmptyState } from '@/shared/ui/states'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'
import { PageToolbar } from '@/shared/ui/page-toolbar'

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
        action={canWrite && !isMobile ? <Button onClick={onCreate}>Nuevo proveedor</Button> : undefined}
      />
    )
  }

  if (isMobile) {
    return (
      <div className="space-y-2">
        {items.map((item) => (
          <div
            key={item.id}
            className="min-h-11 rounded-surface border bg-card p-3 shadow-card active:bg-muted/30"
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
    <div className="space-y-3">
      {canWrite ? (
        <PageToolbar className="rounded-control border px-2 py-2" actions={<Button onClick={onCreate}>Nuevo proveedor</Button>} />
      ) : null}
      <div className="max-w-full overflow-x-auto rounded-surface border bg-card">
        <table className="w-full min-w-[960px] text-sm [&_tbody_tr]:h-10 [&_td]:py-0 [&_th]:py-0 [&_thead_tr]:h-9">
          <thead className="bg-muted/40 text-left">
            <tr>
              <th className="h-9 px-3 py-0">Proveedor</th>
              <th className="h-9 px-3 py-0">NIF</th>
              <th className="h-9 px-3 py-0">Contacto</th>
              <th className="h-9 px-3 py-0">Email</th>
              <th className="h-9 px-3 py-0">Telefono</th>
              <th className="h-9 px-3 py-0">Estado</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id} className="h-10 border-t">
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
