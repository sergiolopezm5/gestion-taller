import { Link } from 'react-router-dom'
import { MoreVertical, Phone, Mail } from 'lucide-react'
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
import { useIsMobile } from '@/shared/hooks/use-is-mobile'

function ActiveBadge({ isActive }: { isActive: boolean }) {
  return (
    <span
      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
        isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-muted text-muted-foreground'
      }`}
    >
      {isActive ? 'Activo' : 'Inactivo'}
    </span>
  )
}

function CustomerActionMenu({ customer, canWrite, onEdit, onToggleActive }: {
  customer: Customer
  canWrite?: boolean
  onEdit?: (customer: Customer) => void
  onToggleActive?: (customer: Customer) => void
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="h-11 w-11 p-0 lg:h-[30px] lg:w-[30px]">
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
              className={customer.isActive ? 'text-destructive focus:text-destructive' : ''}
            >
              {customer.isActive ? 'Desactivar' : 'Activar'}
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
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
  const isMobile = useIsMobile()

  if (customers.length === 0) {
    return <EmptyState title="Sin clientes" subtitle="Crea tu primer cliente para continuar." />
  }

  if (isMobile) {
    return (
      <div className="space-y-2">
        {customers.map((customer) => (
          <div
            key={customer.id}
            className="flex min-h-11 items-start rounded-surface border bg-card shadow-card active:bg-muted/30"
          >
            <Link
              to={`/customers/${customer.id}`}
              className="min-w-0 flex-1 p-3"
            >
              <div className="flex items-center gap-2">
                <p className="truncate text-sm font-medium">{customer.name}</p>
                <ActiveBadge isActive={customer.isActive} />
              </div>
              {customer.nif ? (
                <p className="mt-0.5 text-xs text-muted-foreground">{customer.nif}</p>
              ) : null}
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                {customer.phone ? (
                  <span className="flex items-center gap-1"><Phone className="h-3 w-3" />{customer.phone}</span>
                ) : null}
                {customer.email ? (
                  <span className="flex items-center gap-1"><Mail className="h-3 w-3" />{customer.email}</span>
                ) : null}
              </div>
            </Link>
            <div className="p-1.5">
              <CustomerActionMenu customer={customer} canWrite={canWrite} onEdit={onEdit} onToggleActive={onToggleActive} />
            </div>
          </div>
        ))}
      </div>
    )
  }

  return (
    <div className="max-w-full overflow-x-auto rounded-surface border bg-card">
      <table className="w-full min-w-[720px] text-sm">
        <thead className="bg-muted/50 text-left">
          <tr>
            <th className="h-9 px-3 py-0 font-medium text-muted-foreground">Nombre</th>
            <th className="h-9 px-3 py-0 font-medium text-muted-foreground">NIF/CIF</th>
            <th className="h-9 px-3 py-0 font-medium text-muted-foreground">Teléfono</th>
            <th className="h-9 px-3 py-0 font-medium text-muted-foreground">Ciudad</th>
            <th className="h-9 px-3 py-0 font-medium text-muted-foreground">Email</th>
            <th className="h-9 px-3 py-0 font-medium text-muted-foreground">Estado</th>
            <th className="h-9 px-3 py-0" />
          </tr>
        </thead>
        <tbody>
          {customers.map((customer) => (
            <tr key={customer.id} className="h-10 border-t transition-colors hover:bg-muted/30">
              <td className="px-3 py-2 font-medium">
                <Link to={`/customers/${customer.id}`} className="hover:text-primary hover:underline">
                  {customer.name}
                  {customer.customerType === 'COMPANY' && customer.companyName ? (
                    <span className="ml-1 text-xs text-muted-foreground">({customer.companyName})</span>
                  ) : null}
                </Link>
              </td>
              <td className="px-3 py-2 text-muted-foreground">{customer.nif || '-'}</td>
              <td className="px-3 py-2">{customer.phone || '-'}</td>
              <td className="px-3 py-2 text-muted-foreground">{customer.city || '-'}</td>
              <td className="px-3 py-2">{customer.email || '-'}</td>
              <td className="px-3 py-2"><ActiveBadge isActive={customer.isActive} /></td>
              <td className="px-3 py-2">
                <div className="flex justify-end">
                  <CustomerActionMenu customer={customer} canWrite={canWrite} onEdit={onEdit} onToggleActive={onToggleActive} />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
