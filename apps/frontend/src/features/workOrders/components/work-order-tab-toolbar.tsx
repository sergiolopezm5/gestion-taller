import type { ReactNode } from 'react'
import { Plus, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useWorkOrderReadOnly } from '@/features/workOrders/model/work-order-read-only-context'

export function WorkOrderTabToolbar({
  search,
  onSearchChange,
  placeholder,
  action,
  onAction,
  actionLabel,
}: {
  search: string
  onSearchChange: (value: string) => void
  placeholder: string
  action?: ReactNode
  onAction?: () => void
  actionLabel?: string
}) {
  const readOnly = useWorkOrderReadOnly()
  const resolvedAction = readOnly
    ? null
    : action ??
    (onAction && actionLabel ? (
      <Button type="button" onClick={onAction} className="h-11 w-11 shrink-0 px-0 md:w-auto md:px-3 lg:h-[30px]">
        <Plus className="h-4 w-4" />
        <span className="hidden md:inline">{actionLabel}</span>
        <span className="sr-only md:hidden">{actionLabel}</span>
      </Button>
    ) : null)

  return (
    <div className="rounded-xl border bg-white p-3 shadow-sm md:rounded-2xl">
      <div className="flex items-center gap-2 md:gap-3">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder={placeholder}
            className="h-11 pl-9 lg:h-[30px]"
          />
        </div>
        {resolvedAction}
      </div>
    </div>
  )
}
