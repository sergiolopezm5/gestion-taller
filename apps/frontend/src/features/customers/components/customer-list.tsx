import type { Customer } from '@/features/customers/model/types'
import { EmptyState } from '@/shared/ui/states'

export function CustomerList({ customers }: { customers: Customer[] }) {
  if (customers.length === 0) {
    return <EmptyState title="No customers yet" subtitle="Create your first customer to continue." />
  }

  return (
    <div className="overflow-x-auto rounded-lg border bg-card">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="bg-muted/50 text-left">
          <tr>
            <th className="px-3 py-2">Name</th>
            <th className="px-3 py-2">Phone</th>
            <th className="px-3 py-2">Email</th>
          </tr>
        </thead>
        <tbody>
          {customers.map((customer) => (
            <tr key={customer.id} className="border-t">
              <td className="px-3 py-2 font-medium">{customer.name}</td>
              <td className="px-3 py-2">{customer.phone || '-'}</td>
              <td className="px-3 py-2">{customer.email || '-'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
