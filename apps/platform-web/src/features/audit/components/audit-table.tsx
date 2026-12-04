import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import type { AuditEvent } from '@/features/audit/model/types'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'
import { formatDateTime } from '@/shared/lib/format'

function actorLabel(event: AuditEvent) {
  return event.actor?.email || event.actorId || '—'
}

function targetLabel(event: AuditEvent) {
  const parts = [event.entityType, event.entityId].filter(Boolean)
  return parts.length > 0 ? parts.join(' · ') : '—'
}

export function AuditTable({ items }: { items: AuditEvent[] }) {
  const isMobile = useIsMobile()

  if (isMobile) {
    return (
      <ul className="space-y-3">
        {items.map((event) => (
          <li key={event.id} className="space-y-1 rounded-surface border bg-card p-3 shadow-card">
            <p className="font-mono text-sm font-medium">{event.action}</p>
            <p className="text-sm text-muted-foreground">{formatDateTime(event.createdAt)}</p>
            <p className="break-all text-sm">{actorLabel(event)}</p>
            <p className="break-all text-sm text-muted-foreground">{targetLabel(event)}</p>
            <p className="text-sm text-muted-foreground">{event.ip || '—'}</p>
            <p className="truncate text-xs text-muted-foreground" title={event.userAgent ?? undefined}>
              {event.userAgent || '—'}
            </p>
          </li>
        ))}
      </ul>
    )
  }

  return (
    <div className="overflow-x-auto rounded-surface border bg-card">
      <Table>
        <TableHeader className="bg-muted/40">
          <TableRow>
            <TableHead>Fecha</TableHead>
            <TableHead>Actor</TableHead>
            <TableHead>Acción</TableHead>
            <TableHead>Objetivo</TableHead>
            <TableHead>IP</TableHead>
            <TableHead>Navegador</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((event) => (
            <TableRow key={event.id}>
              <TableCell className="whitespace-nowrap">{formatDateTime(event.createdAt)}</TableCell>
              <TableCell className="break-all">{actorLabel(event)}</TableCell>
              <TableCell className="font-mono">{event.action}</TableCell>
              <TableCell className="break-all">{targetLabel(event)}</TableCell>
              <TableCell>{event.ip || '—'}</TableCell>
              <TableCell className="max-w-64 truncate text-muted-foreground" title={event.userAgent ?? undefined}>
                {event.userAgent || '—'}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
