import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { useInstanceAlerts, useInstanceMutations } from '@/features/instances/hooks/use-instances'
import { ALERT_TYPE, enumLabel, type InstanceAlert } from '@/features/instances/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import { formatDateTime } from '@/shared/lib/format'
import { QueryBoundary } from '@/shared/ui/query-states'
import { EmptyState } from '@/shared/ui/states'
import { StatusBadge } from '@/shared/ui/status-badge'
import { useAppAlert } from '@/shared/ui/use-app-alert'

/** El API devuelve como mucho 200 alertas, de la más reciente a la más antigua. */
const ALERT_LIMIT = 200

/**
 * Alertas de la instancia. OWNER y SUPPORT pueden resolverlas. El `detail` lo genera la
 * plataforma con datos de la instancia (SEC-20): se pinta como texto.
 */
export function InstanceAlertsSection({ instanceId, openCount }: { instanceId: string; openCount: number }) {
  const [includeResolved, setIncludeResolved] = useState(false)
  const query = useInstanceAlerts(instanceId, includeResolved)
  const { resolve } = useInstanceMutations()
  const { alert } = useAppAlert()
  const alerts = query.data

  const onResolve = async (item: InstanceAlert) => {
    try {
      await resolve.mutateAsync({ id: instanceId, alertId: item.id })
    } catch (error) {
      await alert({ tone: 'danger', title: 'No se ha podido resolver la alerta', description: getErrorMessage(error) })
    }
  }

  return (
    <section aria-labelledby="instance-alerts" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 id="instance-alerts" className="text-base font-semibold">
            Alertas
          </h2>
          {openCount > 0 ? <StatusBadge meta={{ label: `${openCount} abiertas`, tone: 'warning' }} /> : null}
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-pressed={includeResolved}
          onClick={() => setIncludeResolved((value) => !value)}
        >
          {includeResolved ? 'Ver solo las abiertas' : 'Ver también las resueltas'}
        </Button>
      </div>
      <QueryBoundary query={query}>
        {alerts && alerts.length === 0 ? (
          <EmptyState
            title={includeResolved ? 'Sin alertas' : 'Sin alertas abiertas'}
            subtitle={includeResolved ? 'Esta instancia no ha tenido ninguna alerta.' : 'Todo en orden.'}
          />
        ) : null}
        {alerts && alerts.length > 0 ? (
          <ul className="space-y-2">
            {alerts.map((item) => (
              <li key={item.id} className="space-y-2 rounded-surface border bg-card p-3 shadow-card">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <p className="break-words font-medium">{enumLabel(ALERT_TYPE, item.type)}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatDateTime(item.createdAt)}
                      {item.resolvedAt ? ` · resuelta el ${formatDateTime(item.resolvedAt)}` : ''}
                    </p>
                  </div>
                  {item.resolvedAt ? (
                    <StatusBadge meta={{ label: 'Resuelta', tone: 'neutral' }} />
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={resolve.isPending}
                      onClick={() => void onResolve(item)}
                    >
                      Marcar como resuelta
                    </Button>
                  )}
                </div>
                {item.detail ? <p className="whitespace-pre-wrap break-words text-sm">{item.detail}</p> : null}
              </li>
            ))}
          </ul>
        ) : null}
        {alerts && alerts.length >= ALERT_LIMIT ? (
          <p className="text-xs text-muted-foreground">Se muestran las {ALERT_LIMIT} más recientes.</p>
        ) : null}
      </QueryBoundary>
    </section>
  )
}
