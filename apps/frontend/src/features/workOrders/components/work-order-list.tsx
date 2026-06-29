import { Link } from 'react-router-dom'
import type { WorkOrderListItem, WorkOrderStatus } from '@/features/workOrders/model/types'
import { WorkOrderStatusBadge } from '@/features/workOrders/components/work-order-status-badge'
import { getWorkOrderCustomerName, getWorkOrderVehiclePlate } from '@/features/workOrders/lib/work-order-display'
import { EmptyState } from '@/shared/ui/states'

const statusOptions: WorkOrderStatus[] = [
  'RECEIVED',
  'IN_PROGRESS',
  'WAITING_PARTS',
  'PENDING_REPAIR',
  'DONE',
  'CANCELLED',
]

export function WorkOrderList({
  items,
  onStatusChange,
  changingStatusId,
}: {
  items: WorkOrderListItem[]
  onStatusChange: (id: string, status: WorkOrderStatus) => void
  changingStatusId?: string
}) {
  if (items.length === 0) {
    return <EmptyState title="No work orders yet" subtitle="Create one to organize repairs." />
  }

  return (
    <div className="overflow-x-auto rounded-lg border bg-card">
      <table className="w-full min-w-[860px] text-sm">
        <thead className="bg-muted/50 text-left">
          <tr>
            <th className="px-3 py-2">Order</th>
            <th className="px-3 py-2">Customer</th>
            <th className="px-3 py-2">Vehicle</th>
            <th className="px-3 py-2">Status</th>
            <th className="px-3 py-2">Update status</th>
          </tr>
        </thead>
        <tbody>
          {items.map((order) => (
            <tr key={order.id} className="border-t">
              <td className="px-3 py-2">
                <Link to={`/work-orders/${order.id}`} className="font-medium text-primary underline-offset-2 hover:underline">
                  {order.internalNumber}
                </Link>
              </td>
              <td className="px-3 py-2">{getWorkOrderCustomerName(order) ?? 'Pendiente asignar'}</td>
              <td className="px-3 py-2">{getWorkOrderVehiclePlate(order) ?? 'Pendiente asignar'}</td>
              <td className="px-3 py-2">
                <WorkOrderStatusBadge status={order.status} />
              </td>
              <td className="px-3 py-2">
                <select
                  value={order.status}
                  onChange={(event) => onStatusChange(order.id, event.target.value as WorkOrderStatus)}
                  disabled={changingStatusId === order.id}
                  className="rounded-md border bg-background px-2 py-1"
                >
                  {statusOptions.map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </select>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
