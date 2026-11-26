import { Link } from 'react-router-dom'
import { CLIENT_STATUS, type ClientStatus } from '@/features/clients/model/types'
import { INSTANCE_STATUS, type InstanceStatus } from '@/features/instances/model/types'
import { useOverview } from '@/features/overview/use-overview'
import { TENANT_STATUS, type ManagedTenantStatus } from '@/features/tenants/model/types'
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

export function HomePage() {
  const query = useOverview()
  const data = query.data
  return (
    <PageContainer>
      <h1 className="mb-4 text-xl font-semibold tracking-tight">Inicio</h1>
      <QueryBoundary query={query}>
        {data ? (
          <div className="grid gap-4 md:grid-cols-3">
            <CountCard<ClientStatus> title="Clientes" to="/clientes" counts={data.clients ?? {}} statuses={CLIENT_STATUS} />
            <CountCard<InstanceStatus> title="Instancias" to="/instancias" counts={data.instances ?? {}} statuses={INSTANCE_STATUS} />
            <CountCard<ManagedTenantStatus> title="Talleres" to="/instancias" counts={data.tenants ?? {}} statuses={TENANT_STATUS} />
          </div>
        ) : null}
      </QueryBoundary>
    </PageContainer>
  )
}
