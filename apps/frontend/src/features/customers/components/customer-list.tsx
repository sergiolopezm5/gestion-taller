import { Link } from 'react-router-dom'
import { MoreVertical } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { Customer } from '@/features/customers/model/types'
import { EmptyState } from '@/shared/ui/states'

function ActiveBadge({ isActive }: { isActive: boolean }) {
  return (
    <span
      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
        isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'
      }`}
    >
      {isActive ? 'Activo' : 'Inactivo'}
    </span>
  )
}

export function CustomerList({
  customers,
  canWrite,
  onEdit,
  onToggleActive,
}: {
  customers: Customer[]
  canWrite?: boolean
  onEdit?: (customer: Customer) => void
  onToggleActive?: (customer: Customer) => void
}) {
  if (customers.length === 0) {
    return <EmptyState title="Sin clientes" subtitle="Crea tu primer cliente para continuar." />
  }

  return (
    <div className="overflow-x-auto rounded-lg border bg-card">
      <table className="w-full min-w-[720px] text-sm">
        <thead className="bg-muted/50 text-left">
          <tr>
            <th className="px-3 py-2.5 font-medium text-muted-foreground">Nombre</th>
            <th className="px-3 py-2.5 font-medium text-muted-foreground">NIF/CIF</th>
            <th className="px-3 py-2.5 font-medium text-muted-foreground">Teléfono</th>
            <th className="px-3 py-2.5 font-medium text-muted-foreground">Ciudad</th>
            <th className="px-3 py-2.5 font-medium text-muted-foreground">Email</th>
            <th className="px-3 py-2.5 font-medium text-muted-foreground">Estado</th>
            <th className="px-3 py-2.5" />
          </tr>
        </thead>
        <tbody>
          {customers.map((customer) => (
            <tr key={customer.id} className="border-t transition-colors hover:bg-muted/30">
              <td className="px-3 py-2 font-medium">
                <Link
                  to={`/customers/${customer.id}`}
                  className="hover:text-primary hover:underline"
                >
                  {customer.name}
                  {customer.customerType === 'COMPANY' && customer.companyName ? (
                    <span className="ml-1 text-xs text-muted-foreground">
                      ({customer.companyName})
                    </span>
                  ) : null}
                </Link>
              </td>
              <td className="px-3 py-2 text-muted-foreground">{customer.nif || '-'}</td>
              <td className="px-3 py-2">{customer.phone || '-'}</td>
              <td className="px-3 py-2 text-muted-foreground">{customer.city || '-'}</td>
              <td className="px-3 py-2">{customer.email || '-'}</td>
              <td className="px-3 py-2">
                <ActiveBadge isActive={customer.isActive} />
              </td>
              <td className="px-3 py-2">
                <div className="flex justify-end">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                        <MoreVertical className="h-4 w-4" />
                        <span className="sr-only">Acciones</span>
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem asChild>
                        <Link to={`/customers/${customer.id}`}>Ver detalle</Link>
                      </DropdownMenuItem>
                      {canWrite ? (
                        <>
                          <DropdownMenuItem onClick={() => onEdit?.(customer)}>
                            Editar
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            onClick={() => onToggleActive?.(customer)}
                            className={
                              customer.isActive
                                ? 'text-destructive focus:text-destructive'
                                : ''
                            }
                          >
                            {customer.isActive ? 'Desactivar' : 'Activar'}
                          </DropdownMenuItem>
                        </>
                      ) : null}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
