import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { useSession } from '@/features/auth/hooks/use-session'
import { AuditTable } from '@/features/audit/components/audit-table'
import { useAuditList } from '@/features/audit/hooks/use-audit'
import { useTeamList } from '@/features/team/hooks/use-team'
import { getErrorMessage } from '@/shared/api/http-client'
import type { AuditFilters } from '@/shared/api/query-keys'
import { endOfDayIso, startOfDayIso } from '@/shared/lib/date-time'
import { FormField } from '@/shared/ui/form-field'
import { PageContainer } from '@/shared/ui/page-container'
import { EmptyState, ErrorState, LoadingState } from '@/shared/ui/states'

const PAGE_SIZE = 25

type FormValues = { actorId: string; action: string; from: string; to: string }
const EMPTY_FORM: FormValues = { actorId: '', action: '', from: '', to: '' }

function toFilters(values: FormValues, page: number): AuditFilters {
  return {
    actorId: values.actorId || undefined,
    action: values.action.trim() || undefined,
    from: startOfDayIso(values.from),
    to: endOfDayIso(values.to),
    page,
    pageSize: PAGE_SIZE,
  }
}

export function AuditPage() {
  const session = useSession()
  const isOwner = session.data?.role === 'OWNER'
  // Solo OWNER puede listar el equipo; SOPORTE filtra sin selector de actor.
  const teamQuery = useTeamList(isOwner)
  const [form, setForm] = useState<FormValues>(EMPTY_FORM)
  const [applied, setApplied] = useState<FormValues>(EMPTY_FORM)
  const [page, setPage] = useState(1)

  const auditQuery = useAuditList(toFilters(applied, page))
  const data = auditQuery.data
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    setApplied(form)
    setPage(1)
  }

  const onClear = () => {
    setForm(EMPTY_FORM)
    setApplied(EMPTY_FORM)
    setPage(1)
  }

  return (
    <PageContainer className="space-y-4">
      <h1 className="text-xl font-semibold tracking-tight">Auditoría</h1>

      <form
        onSubmit={onSubmit}
        className="grid gap-3 rounded-surface border bg-card p-3 shadow-card sm:grid-cols-2 lg:grid-cols-4"
      >
        {isOwner ? (
          <div className="space-y-1.5">
            <Label htmlFor="audit-actor">Actor</Label>
            <Select
              id="audit-actor"
              value={form.actorId}
              onChange={(event) => setForm((current) => ({ ...current, actorId: event.target.value }))}
            >
              <option value="">Todos</option>
              {(teamQuery.data ?? []).map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name}
                </option>
              ))}
            </Select>
          </div>
        ) : null}
        <FormField
          id="audit-action"
          label="Acción"
          placeholder="Por ejemplo, auth.login"
          value={form.action}
          onChange={(event) => setForm((current) => ({ ...current, action: event.target.value }))}
        />
        <FormField
          id="audit-from"
          label="Desde"
          type="date"
          value={form.from}
          onChange={(event) => setForm((current) => ({ ...current, from: event.target.value }))}
        />
        <FormField
          id="audit-to"
          label="Hasta"
          type="date"
          value={form.to}
          onChange={(event) => setForm((current) => ({ ...current, to: event.target.value }))}
        />
        <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-4">
          <Button type="submit">Filtrar</Button>
          <Button type="button" variant="outline" onClick={onClear}>
            Limpiar filtros
          </Button>
        </div>
      </form>

      {auditQuery.isPending ? <LoadingState /> : null}
      {auditQuery.isError ? (
        <ErrorState
          message={getErrorMessage(auditQuery.error)}
          action={
            <Button type="button" variant="outline" size="sm" onClick={() => void auditQuery.refetch()}>
              Reintentar
            </Button>
          }
        />
      ) : null}
      {data && data.items.length === 0 ? (
        <EmptyState title="Sin eventos" subtitle="No hay eventos que coincidan con los filtros." />
      ) : null}
      {data && data.items.length > 0 ? (
        <>
          <AuditTable items={data.items} />
          <nav aria-label="Paginación" className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">
              Página {data.page} de {totalPages} · {data.total} eventos
            </p>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={page <= 1 || auditQuery.isFetching}
                onClick={() => setPage((current) => current - 1)}
              >
                Anterior
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={page >= totalPages || auditQuery.isFetching}
                onClick={() => setPage((current) => current + 1)}
              >
                Siguiente
              </Button>
            </div>
          </nav>
        </>
      ) : null}
    </PageContainer>
  )
}
