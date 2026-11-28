import { Link } from 'react-router-dom'
import { CLIENT_STATUS, type ClientStatus } from '@/features/clients/model/types'
import { INSTANCE_STATUS, type InstanceStatus } from '@/features/instances/model/types'
import { useOverview } from '@/features/overview/use-overview'
import { TENANT_STATUS, type ManagedTenantStatus } from '@/features/tenants/model/types'
import { cn } from '@/lib/utils'
import { PageContainer } from '@/shared/ui/page-container'
import { QueryBoundary } from '@/shared/ui/query-states'
import { StatusBadge, type StatusMeta } from '@/shared/ui/status-badge'

function CountCard<K extends string>({
  title,
  to,
  counts,
  statuses,
}: {
  title: string
  to: string
  counts: Partial<Record<string, number>>
  statuses: Record<K, StatusMeta>
}) {
  return (
    <section aria-label={title} className="space-y-3 rounded-surface border bg-card p-4 shadow-card">
      <h2 className="text-base font-semibold">
        <Link to={to} className="text-primary hover:underline">
          {title}
        </Link>
      </h2>
      <ul className="space-y-2">
        {(Object.keys(statuses) as K[]).map((status) => (
          <li key={status} className="flex items-center justify-between gap-2 text-sm">
            <StatusBadge meta={statuses[status]} />
            <span className="font-semibold tabular-nums" aria-label={`${statuses[status].label}: ${counts[status] ?? 0}`}>
              {counts[status] ?? 0}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Un número que pide atención: tono de aviso si hay alguno y mensaje tranquilo si es 0. */
function AttentionCard({ title, count, emptyText, text }: { title: string; count: number; emptyText: string; text: string }) {
  const attention = count > 0
  return (
    <section
      aria-label={title}
      className={cn(
        'space-y-2 rounded-surface border bg-card p-4 shadow-card',
        attention && 'border-warning/50 bg-warning/5',
      )}
    >
      <h2 className="text-base font-semibold">
        <Link to="/instancias" className="text-primary hover:underline">
          {title}
        </Link>
      </h2>
      {attention ? (
        <p className="flex items-baseline gap-2">
          <span className="text-2xl font-semibold tabular-nums text-warning">{count}</span>
          <span className="text-sm text-muted-foreground">{text}</span>
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <StatusBadge meta={{ label: 'Todo en orden', tone: 'success' }} />
          <span>{emptyText}</span>
        </div>
      )}
    </section>
  )
}

function WithoutLicenseCard({ dedicated, saas }: { dedicated: number; saas: number }) {
  const total = dedicated + saas
  return (
    <section
      aria-label="Sin licencia"
      className={cn('space-y-2 rounded-surface border bg-card p-4 shadow-card', total > 0 && 'border-warning/50 bg-warning/5')}
    >
      <h2 className="text-base font-semibold">
        <Link to="/instancias" className="text-primary hover:underline">
          Sin licencia
        </Link>
      </h2>
      {total > 0 ? (
        <ul className="space-y-1 text-sm">
          <li className="flex items-baseline gap-2">
            <span className="text-2xl font-semibold tabular-nums text-warning">{dedicated}</span>
            <span className="text-muted-foreground">instancias dedicadas sin licencia</span>
          </li>
          <li className="flex items-baseline gap-2">
            <span className="text-2xl font-semibold tabular-nums text-warning">{saas}</span>
            <span className="text-muted-foreground">talleres de la SaaS sin licencia</span>
          </li>
        </ul>
      ) : (
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <StatusBadge meta={{ label: 'Todo en orden', tone: 'success' }} />
          <span>Todas las instancias dedicadas y los talleres activos tienen licencia.</span>
        </div>
      )}
    </section>
  )
}

export function HomePage() {
  const query = useOverview()
  const data = query.data
  return (
    <PageContainer>
      <h1 className="mb-4 text-xl font-semibold tracking-tight">Inicio</h1>
      <QueryBoundary query={query}>
        {data ? (
          <div className="space-y-4">
            <div className="grid gap-4 md:grid-cols-3">
              <AttentionCard
                title="Sin contacto"
                count={data.instancesWithoutContact ?? 0}
                text="instancias registradas sin latido en 45 minutos"
                emptyText="Todas las instancias registradas han contactado."
              />
              <AttentionCard
                title="Alertas abiertas"
                count={data.openAlerts ?? 0}
                text="alertas de instancias por revisar"
                emptyText="No hay alertas abiertas."
              />
              <WithoutLicenseCard
                dedicated={data.withoutLicense?.dedicatedInstances ?? 0}
                saas={data.withoutLicense?.saasTenants ?? 0}
              />
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              <CountCard<ClientStatus> title="Clientes" to="/clientes" counts={data.clients ?? {}} statuses={CLIENT_STATUS} />
              <CountCard<InstanceStatus> title="Instancias" to="/instancias" counts={data.instances ?? {}} statuses={INSTANCE_STATUS} />
              <CountCard<ManagedTenantStatus> title="Talleres" to="/instancias" counts={data.tenants ?? {}} statuses={TENANT_STATUS} />
            </div>
          </div>
        ) : null}
      </QueryBoundary>
    </PageContainer>
  )
}
