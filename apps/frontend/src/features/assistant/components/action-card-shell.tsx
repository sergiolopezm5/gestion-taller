import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, type LucideIcon } from 'lucide-react'
import { appliedWorkOrderId, actionStatusLabel, actionTypeLabel, isAppointmentAction } from '@/features/assistant/lib/draft-rules'
import type { DraftAction } from '@/features/assistant/model/types'
import { cn } from '@/lib/utils'

/**
 * Marco común de las tarjetas de acción: título, estado (fallida, hecha, pendiente, rechazada),
 * avisos y enlace a la OT. El contenido propio de cada acción va como `children`.
 */
export function ActionCardShell({
  action,
  icon: Icon,
  rejectReason,
  onNavigate,
  children,
}: {
  action: DraftAction
  icon: LucideIcon
  /** Motivo con el que un administrador rechazó el borrador. */
  rejectReason?: string | null
  onNavigate?: () => void
  children?: ReactNode
}) {
  const orderId = action.status === 'APPLIED' ? appliedWorkOrderId(action) : null
  const partial = action.resolved?.partialMatch === true
  const agenda = action.status === 'APPLIED' && isAppointmentAction(action)
  const failed = action.status === 'FAILED'
  const rejected = action.status === 'REJECTED'

  return (
    <div
      className={cn(
        'space-y-3 rounded-surface border bg-card p-3 shadow-card',
        failed && 'border-destructive/40',
        rejected && 'border-destructive/30',
      )}
    >
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{actionTypeLabel(action.type)}</p>
          {action.status === 'PENDING_APPROVAL' ? (
            <p className="text-sm text-muted-foreground">{actionStatusLabel(action.status)}</p>
          ) : null}
        </div>
        {action.status === 'APPLIED' ? (
          <span className="shrink-0 text-sm font-medium text-success">{actionStatusLabel(action.status)}</span>
        ) : rejected ? (
          <span className="shrink-0 text-sm font-medium text-destructive">{actionStatusLabel(action.status)}</span>
        ) : null}
      </div>

      {partial ? (
        <p className="flex gap-2 rounded-control border border-warning/40 bg-warning/10 p-2 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          Coincidencia aproximada: comprueba que es la correcta antes de confirmar.
        </p>
      ) : null}

      {action.warnings.map((warning) => (
        <p key={warning} className="flex gap-2 text-sm text-muted-foreground">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          {warning}
        </p>
      ))}

      {children}

      {failed ? (
        <p className="text-sm text-destructive" role="alert">
          {action.error ?? 'No se pudo aplicar. Inténtalo de nuevo.'}
        </p>
      ) : null}
      {rejected && rejectReason ? <p className="text-sm text-muted-foreground">Motivo: {rejectReason}</p> : null}
      {agenda ? (
        <Link
          to="/schedule"
          onClick={onNavigate}
          className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline lg:min-h-0"
        >
          Ver en la agenda
        </Link>
      ) : null}
      {orderId ? (
        <Link
          to={`/work-orders/${orderId}`}
          onClick={onNavigate}
          className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline lg:min-h-0"
        >
          Ver la orden de trabajo
        </Link>
      ) : null}
    </div>
  )
}
