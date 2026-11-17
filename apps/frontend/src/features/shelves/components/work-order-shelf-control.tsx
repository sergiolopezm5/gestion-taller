import { useMemo } from 'react'
import { Check, ChevronDown, Package } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  useAssignWorkOrderShelf,
  useReleaseWorkOrderShelf,
  useShelves,
  useWorkOrderShelf,
} from '@/features/shelves/hooks/use-shelves'
import type { Shelf } from '@/features/shelves/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import { useAppAlert } from '@/shared/ui/use-app-alert'
import { cn } from '@/lib/utils'

function occupantOf(shelf: Shelf) {
  const workOrder = shelf.assignments[0]?.workOrder
  if (!workOrder) return null
  return { ...workOrder, plate: workOrder.vehicle?.plate ?? workOrder.vehiclePlateText ?? null }
}

/**
 * Estantería de la OT: se asigna sola al crear la OT (la primera libre) y aquí
 * se cambia o se quita. Elegir una ocupada avisa y, si se confirma, se la quita
 * a la otra orden.
 */
export function WorkOrderShelfControl({
  workOrderId,
  disabled,
  readOnly,
  size = 'sm',
}: {
  workOrderId: string
  disabled?: boolean
  /** Solo muestra la estantería asignada (sin menú). */
  readOnly?: boolean
  size?: 'sm' | 'default'
}) {
  const { alert, confirm } = useAppAlert()
  const assignmentQuery = useWorkOrderShelf(workOrderId)
  const shelvesQuery = useShelves(false, !disabled && !readOnly)
  const assign = useAssignWorkOrderShelf()
  const release = useReleaseWorkOrderShelf()
  const assignment = assignmentQuery.data?.stagingSlot ? assignmentQuery.data : null
  const busy = assign.isPending || release.isPending
  const shelves = useMemo(
    () =>
      (shelvesQuery.data ?? [])
        .filter((shelf) => shelf.isActive)
        .sort((a, b) => a.code.localeCompare(b.code, 'es', { numeric: true })),
    [shelvesQuery.data],
  )

  async function run(action: () => Promise<unknown>) {
    try {
      await action()
    } catch (error) {
      await alert({ tone: 'danger', title: 'No se pudo cambiar la estantería', description: getErrorMessage(error) })
    }
  }

  async function choose(shelf: Shelf) {
    const occupant = occupantOf(shelf)
    if (occupant && occupant.id !== workOrderId) {
      const accepted = await confirm({
        tone: 'warning',
        title: `La estantería ${shelf.code} está ocupada`,
        description: `Está asignada a la OT ${occupant.internalNumber}${occupant.plate ? ` (${occupant.plate})` : ''}. Si continúas, esa orden se quedará sin estantería.`,
        confirmAction: { label: 'Asignarla aquí' },
      })
      if (!accepted) return
      await run(() => assign.mutateAsync({ workOrderId, stagingSlotId: shelf.id, force: true }))
      return
    }
    await run(() => assign.mutateAsync({ workOrderId, stagingSlotId: shelf.id }))
  }

  const label = assignment ? (
    <span className="font-semibold">{assignment.stagingSlot.code}</span>
  ) : (
    <span className="text-muted-foreground">Sin estantería</span>
  )
  const title = assignment ? `Estantería ${assignment.stagingSlot.code}` : 'Sin estantería'

  if (readOnly) {
    if (!assignment) return null
    return (
      <span title={title} className={cn(buttonVariants({ variant: 'outline', size }), 'pointer-events-none gap-2')}>
        <Package className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
        {label}
      </span>
    )
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild disabled={disabled || busy}>
        <Button type="button" variant="outline" size={size} className="gap-2" title={title} aria-label={title}>
          <Package className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
          {label}
          <ChevronDown className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Estantería</DropdownMenuLabel>
        <div className="max-h-72 overflow-y-auto">
          {shelvesQuery.isLoading ? <DropdownMenuItem disabled>Cargando…</DropdownMenuItem> : null}
          {!shelvesQuery.isLoading && shelves.length === 0 ? (
            <DropdownMenuItem disabled>No hay estanterías (se crean en Ajustes)</DropdownMenuItem>
          ) : null}
          {shelves.map((shelf) => {
            const occupant = occupantOf(shelf)
            const isCurrent = assignment?.stagingSlotId === shelf.id
            return (
              <DropdownMenuItem
                key={shelf.id}
                disabled={isCurrent}
                onSelect={() => void choose(shelf)}
                className="gap-2"
              >
                <span className="min-w-8 font-semibold">{shelf.code}</span>
                <span className={cn('ml-auto truncate text-xs', occupant && !isCurrent ? 'text-warning' : 'text-muted-foreground')}>
                  {isCurrent ? 'esta orden' : occupant ? `${occupant.internalNumber}${occupant.plate ? ` · ${occupant.plate}` : ''}` : 'libre'}
                </span>
                {isCurrent ? <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : null}
              </DropdownMenuItem>
            )
          })}
        </div>
        {assignment ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onSelect={() => void run(() => release.mutateAsync(workOrderId))}
            >
              Quitar estantería
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
