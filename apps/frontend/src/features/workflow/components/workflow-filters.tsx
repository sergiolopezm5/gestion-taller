import { useQuery } from '@tanstack/react-query'
import { Filter, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { getAssignableUsersRequest } from '@/features/users/api/users-api'
import {
  WORK_ORDER_PRIORITY_LABELS,
  WORK_ORDER_PRIORITY_ORDER,
} from '@/features/workOrders/model/status'
import { countActiveFilters } from '@/features/workflow/model/card-display'
import type { WorkflowFilters, WorkOrderPriority } from '@/features/workflow/model/types'
import { queryKeys } from '@/shared/api/query-keys'
import { cn } from '@/lib/utils'

export function WorkflowFiltersButton({
  filters,
  onChange,
  availableTags,
}: {
  filters: WorkflowFilters
  onChange: (next: WorkflowFilters) => void
  availableTags: string[]
}) {
  const usersQuery = useQuery({
    queryKey: queryKeys.usersAssignable,
    queryFn: getAssignableUsersRequest,
  })
  const active = countActiveFilters(filters)

  function togglePriority(priority: WorkOrderPriority) {
    const current = new Set(filters.priority ?? [])
    if (current.has(priority)) current.delete(priority)
    else current.add(priority)
    onChange({ ...filters, priority: [...current] })
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" className="gap-2">
          <Filter className="h-4 w-4" />
          <span className="hidden sm:inline">Filtros</span>
          {active > 0 ? (
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-semibold text-primary-foreground">
              {active}
            </span>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 space-y-4 p-4">
        <div className="space-y-2">
          <p className="text-sm font-medium">Prioridad</p>
          <div className="flex flex-wrap gap-1.5">
            {WORK_ORDER_PRIORITY_ORDER.map((priority) => {
              const selected = filters.priority?.includes(priority) ?? false
              return (
                <button
                  key={priority}
                  type="button"
                  onClick={() => togglePriority(priority)}
                  aria-pressed={selected}
                  className={cn(
                    'rounded-full border px-2.5 py-1 text-xs font-medium transition-colors',
                    selected ? 'border-primary bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted',
                  )}
                >
                  {WORK_ORDER_PRIORITY_LABELS[priority]}
                </button>
              )
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="workflow-filter-mechanic">Mecánico</Label>
          <Select
            id="workflow-filter-mechanic"
            value={filters.mechanicId ?? ''}
            onChange={(event) => onChange({ ...filters, mechanicId: event.target.value || undefined })}
          >
            <option value="">Todos</option>
            {(usersQuery.data ?? []).map((user) => (
              <option key={user.id} value={user.id}>
                {user.displayName || user.email}
              </option>
            ))}
          </Select>
        </div>

        {availableTags.length > 0 ? (
          <div className="space-y-1.5">
            <Label htmlFor="workflow-filter-tag">Etiqueta</Label>
            <Select
              id="workflow-filter-tag"
              value={filters.tag ?? ''}
              onChange={(event) => onChange({ ...filters, tag: event.target.value || undefined })}
            >
              <option value="">Todas</option>
              {availableTags.map((tag) => (
                <option key={tag} value={tag}>
                  {tag}
                </option>
              ))}
            </Select>
          </div>
        ) : null}

        <div className="space-y-3">
          <label className="flex items-center justify-between gap-3 text-sm">
            <span>Solo vehículos en el taller</span>
            <Switch checked={Boolean(filters.onSite)} onCheckedChange={(checked) => onChange({ ...filters, onSite: checked || undefined })} />
          </label>
          <label className="flex items-center justify-between gap-3 text-sm">
            <span>Solo con entrega retrasada</span>
            <Switch checked={Boolean(filters.overdue)} onCheckedChange={(checked) => onChange({ ...filters, overdue: checked || undefined })} />
          </label>
        </div>

        {active > 0 ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="w-full gap-1.5"
            onClick={() => onChange({ search: filters.search })}
          >
            <X className="h-3.5 w-3.5" />
            Quitar filtros
          </Button>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}
