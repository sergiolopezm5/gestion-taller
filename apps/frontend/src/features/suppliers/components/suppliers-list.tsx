import { Button } from '@/components/ui/button'
import type { Supplier } from '@/features/suppliers/model/types'
import { EmptyState } from '@/shared/ui/states'

export function SuppliersList({
  items,
  canWrite,
  onCreate,
}: {
  items: Supplier[]
  canWrite: boolean
  onCreate: () => void
}) {
  if (items.length === 0) {
    return (
      <EmptyState
        title="Sin proveedores"
        subtitle="Crea el primer proveedor para centralizar compras y recepciones."
        action={canWrite ? <Button onClick={onCreate}>Nuevo proveedor</Button> : undefined}
      />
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
