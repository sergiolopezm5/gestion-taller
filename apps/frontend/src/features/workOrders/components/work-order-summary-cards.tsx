import type { ReactNode } from 'react'
import { Car, User } from 'lucide-react'
import type { WorkOrderDetail } from '@/features/workOrders/model/types'

type Props = {
  order: WorkOrderDetail
  onOpenCustomer: () => void
  onOpenVehicle: () => void
  variant?: 'card' | 'inline'
}

function InfoCard({
  icon,
  title,
  lines,
  onClick,
  variant = 'card',
}: {
  icon: ReactNode
  title: string
  lines: string[]
  onClick: () => void
  variant?: 'card' | 'inline'
}) {
  const isInline = variant === 'inline'

  return (
    <button
      type="button"
      onClick={onClick}
      className={
        isInline
          ? 'flex w-full items-center gap-3 rounded-lg border bg-white px-3 py-2.5 text-left transition hover:border-primary/40 hover:bg-blue-50/10'
          : 'flex w-full items-start gap-3 rounded-2xl border bg-white p-4 text-left shadow-sm transition hover:border-primary/40 hover:bg-blue-50/20'
      }
    >
      <span
        className={
          isInline
            ? 'grid h-8 w-8 shrink-0 place-items-center rounded-md bg-blue-50 text-primary'
            : 'grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-primary'
        }
      >
        {icon}
      </span>
      <div className="min-w-0">
        <p className={isInline ? 'truncate text-sm font-medium text-slate-900' : 'truncate font-semibold text-slate-900'}>
          {title}
        </p>
        <p className="truncate text-xs text-muted-foreground">{lines[0] ?? ''}</p>
        {!isInline && lines.slice(1).map((line, idx) => (
          <p key={`${line}-${idx}`} className="truncate text-sm text-muted-foreground">
            {line}
          </p>
        ))}
      </div>
    </button>
  )
}

export function WorkOrderSummaryCards({
  order,
  onOpenCustomer,
  onOpenVehicle,
  variant = 'card',
}: Props) {
  const customer = order.customer
  const vehicle = order.vehicle
  const isInline = variant === 'inline'

  return (
    <div className={isInline ? 'grid gap-2 md:grid-cols-2' : 'grid gap-3 lg:grid-cols-2'}>
      <InfoCard
        variant={variant}
        icon={<User className="h-5 w-5" />}
        title={customer?.name ?? 'Cliente sin asignar'}
        lines={[
          customer?.phone || 'Sin teléfono',
          customer?.email || 'Sin email',
        ]}
        onClick={onOpenCustomer}
      />
      <InfoCard
        variant={variant}
        icon={<Car className="h-5 w-5" />}
        title={vehicle?.plate ?? 'Vehículo sin asignar'}
        lines={[
          [vehicle?.brand, vehicle?.model].filter(Boolean).join(' ') || 'Sin marca/modelo',
          vehicle?.vin ? `VIN: ${vehicle.vin}` : 'VIN no disponible',
        ]}
        onClick={onOpenVehicle}
      />
    </div>
  )
}
