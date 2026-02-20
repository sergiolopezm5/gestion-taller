import type { Customer } from '@/features/customers/model/types'
import type { Vehicle } from '@/features/vehicles/model/types'
import { EmptyState } from '@/shared/ui/states'

export function VehicleList({
  vehicles,
  customerById,
}: {
  vehicles: Vehicle[]
  customerById: Record<string, Customer>
}) {
  if (vehicles.length === 0) {
    return <EmptyState title="No vehicles yet" subtitle="Create a vehicle to continue." />
  }

  return (
    <div className="overflow-x-auto rounded-lg border bg-card">
      <table className="w-full min-w-[720px] text-sm">
        <thead className="bg-muted/50 text-left">
          <tr>
            <th className="px-3 py-2">Plate</th>
            <th className="px-3 py-2">Brand / Model</th>
            <th className="px-3 py-2">Customer</th>
            <th className="px-3 py-2">VIN</th>
          </tr>
        </thead>
        <tbody>
          {vehicles.map((vehicle) => (
            <tr key={vehicle.id} className="border-t">
              <td className="px-3 py-2 font-medium">{vehicle.plate}</td>
              <td className="px-3 py-2">{[vehicle.brand, vehicle.model].filter(Boolean).join(' ') || '-'}</td>
              <td className="px-3 py-2">{customerById[vehicle.customerId]?.name || vehicle.customerId}</td>
              <td className="px-3 py-2">{vehicle.vin || '-'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
