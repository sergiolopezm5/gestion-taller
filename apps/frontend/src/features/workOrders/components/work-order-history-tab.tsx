import { ArrowRight } from 'lucide-react'
import { WorkOrderStatusBadge } from '@/features/workOrders/components/work-order-status-badge'
import { useWorkOrderStatusHistory } from '@/features/workOrders/hooks/use-work-order-lifecycle'
import { STATUS_CHANGE_SOURCE_LABELS } from '@/features/workOrders/model/status'
import { formatDurationShort, formatRelativeDateTime } from '@/shared/lib/date-time'
import { EmptyState, ErrorState, LoadingState } from '@/shared/ui/states'
import { getErrorMessage } from '@/shared/api/http-client'

/** Línea de tiempo de los cambios de estado de la OT, con el tiempo en cada fase. */
export function WorkOrderHistoryTab({ workOrderId }: { workOrderId: string }) {
  const query = useWorkOrderStatusHistory(workOrderId)

  if (query.isLoading) return <LoadingState label="Cargando historial…" />
  if (query.error) return <ErrorState message={getErrorMessage(query.error)} />
  const entries = query.data ?? []
  if (entries.length === 0) {
    return <EmptyState title="Sin cambios registrados" subtitle="Los cambios de estado aparecerán aquí." />
  }

  return (
    <ol className="relative space-y-4 border-l pl-5">
      {entries.map((entry, index) => {
        // La lista viene de más reciente a más antiguo: la duración de una fase
        // es la distancia hasta el cambio siguiente (el anterior en la lista).
        const nextChange = index > 0 ? new Date(entries[index - 1].createdAt) : new Date()
        const minutes = Math.round((nextChange.getTime() - new Date(entry.createdAt).getTime()) / 60_000)
        return (
          <li key={entry.id} className="relative">
            <span className="absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-background bg-primary" aria-hidden="true" />
            <div className="flex flex-wrap items-center gap-2">
              {entry.fromStatus ? (
                <>
                  <WorkOrderStatusBadge status={entry.fromStatus} showDot={false} />
                  <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                </>
              ) : (
                <span className="text-xs font-medium text-muted-foreground">Apertura</span>
              )}
              <WorkOrderStatusBadge status={entry.toStatus} />
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {formatRelativeDateTime(entry.createdAt)} · {STATUS_CHANGE_SOURCE_LABELS[entry.source]}
              {entry.user ? ` · ${entry.user.displayName || entry.user.email}` : ''}
              {` · ${index === 0 ? 'lleva' : 'estuvo'} ${formatDurationShort(minutes)}`}
            </p>
            {entry.reason ? <p className="mt-1 text-sm text-foreground">{entry.reason}</p> : null}
          </li>
        )
      })}
    </ol>
  )
}
