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
import type { Vehicle } from '@/features/vehicles/model/types'
import { EmptyState } from '@/shared/ui/states'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'

const FUEL_LABELS: Record<string, string> = {
  GASOLINE: 'Gasolina',
  DIESEL: 'Diésel',
  ELECTRIC: 'Eléctrico',
  HYBRID: 'Híbrido',
  LPG: 'GLP',
  OTHER: 'Otro',
}

function ItvBadge({ date }: { date: string | null | undefined }) {
  if (!date) return <span className="text-muted-foreground">-</span>

  const expiry = new Date(date)
  const now = new Date()
  const diffDays = Math.ceil((expiry.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
  const formatted = expiry.toLocaleDateString('es-ES', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })

  if (diffDays < 0) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700">
        Vencida · {formatted}
      </span>
    )
  }

  if (diffDays <= 30) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700">
        Vence pronto · {formatted}
      </span>
    )
  }

  return <span className="text-sm">{formatted}</span>
}

export function VehicleList({
  vehicles,
  canWrite,
  onEdit,
  onDelete,
}: {
  vehicles: Vehicle[]
  canWrite?: boolean
  onEdit?: (vehicle: Vehicle) => void
  onDelete?: (vehicle: Vehicle) => void
}) {
  const isMobile = useIsMobile()

  if (vehicles.length === 0) {
    return (
      <EmptyState title="Sin vehículos" subtitle="Registra un vehículo para continuar." />
    )
  }

  if (isMobile) {
    return (
      <div className="space-y-2">
        {vehicles.map((vehicle) => (
          <Link
            key={vehicle.id}
            to={`/vehicles/${vehicle.id}`}
            className="block rounded-lg border bg-card p-3 active:bg-muted/30"
          >
            <div className="flex items-start justify-between">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold font-mono">{vehicle.plate}</p>
                <p className="mt-0.5 text-sm text-foreground">
                  {[vehicle.brand, vehicle.model].filter(Boolean).join(' ') || '-'}
                  {vehicle.year ? <span className="text-muted-foreground"> · {vehicle.year}</span> : null}
                </p>
                {vehicle.customer ? (
                  <p className="mt-1 text-xs text-muted-foreground">{vehicle.customer.name}</p>
                ) : null}
                <div className="mt-1.5">
                  <ItvBadge date={vehicle.itvExpiryDate} />
                </div>
              </div>
              <div onClick={(e) => e.preventDefault()}>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                      <MoreVertical className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem asChild>
                      <Link to={`/vehicles/${vehicle.id}`}>Ver detalle</Link>
                    </DropdownMenuItem>
                    {canWrite ? (
                      <>
                        <DropdownMenuItem onClick={() => onEdit?.(vehicle)}>Editar</DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onClick={() => onDelete?.(vehicle)} className="text-destructive focus:text-destructive">
                          Eliminar
                        </DropdownMenuItem>
                      </>
                    ) : null}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
          </Link>
        ))}
      </div>
    )
  }

  return (
    <div className="overflow-x-auto rounded-lg border bg-card">
      <table className="w-full min-w-[800px] text-sm">
        <thead className="bg-muted/50 text-left">
          <tr>
            <th className="px-3 py-2.5 font-medium text-muted-foreground">Matrícula</th>
            <th className="px-3 py-2.5 font-medium text-muted-foreground">Marca / Modelo</th>
            <th className="px-3 py-2.5 font-medium text-muted-foreground">Año</th>
            <th className="px-3 py-2.5 font-medium text-muted-foreground">Combustible</th>
            <th className="px-3 py-2.5 font-medium text-muted-foreground">Cliente</th>
            <th className="px-3 py-2.5 font-medium text-muted-foreground">ITV</th>
            <th className="px-3 py-2.5" />
          </tr>
        </thead>
        <tbody>
          {vehicles.map((vehicle) => (
            <tr key={vehicle.id} className="border-t transition-colors hover:bg-muted/30">
              <td className="px-3 py-2 font-medium">
                <Link
                  to={`/vehicles/${vehicle.id}`}
                  className="hover:text-primary hover:underline"
                >
                  {vehicle.plate}
                </Link>
              </td>
              <td className="px-3 py-2">
                {[vehicle.brand, vehicle.model].filter(Boolean).join(' ') || '-'}
              </td>
              <td className="px-3 py-2 text-muted-foreground">{vehicle.year ?? '-'}</td>
              <td className="px-3 py-2 text-muted-foreground">
                {vehicle.fuelType ? FUEL_LABELS[vehicle.fuelType] : '-'}
              </td>
              <td className="px-3 py-2">
                {vehicle.customer ? (
                  <Link
                    to={`/customers/${vehicle.customer.id}`}
                    className="hover:text-primary hover:underline"
                  >
                    {vehicle.customer.name}
                  </Link>
                ) : (
                  '-'
                )}
              </td>
              <td className="px-3 py-2">
                <ItvBadge date={vehicle.itvExpiryDate} />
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
                        <Link to={`/vehicles/${vehicle.id}`}>Ver detalle</Link>
                      </DropdownMenuItem>
                      {canWrite ? (
                        <>
                          <DropdownMenuItem onClick={() => onEdit?.(vehicle)}>
                            Editar
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            onClick={() => onDelete?.(vehicle)}
                            className="text-destructive focus:text-destructive"
                          >
                            Eliminar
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
