import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { ROLE_LABEL } from '@/features/auth/model/types'
import type { TeamAction } from '@/features/team/api/team-api'
import { MemberActions } from '@/features/team/components/member-actions'
import type { TeamMember } from '@/features/team/model/types'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'
import { formatDateTime } from '@/shared/lib/format'

type Props = {
  members: TeamMember[]
  currentUserId?: string
  busy: boolean
  onChangeRole: (member: TeamMember) => void
  onAction: (member: TeamMember, action: TeamAction) => void
}

function StatusBadge({ member }: { member: TeamMember }) {
  return (
    <Badge variant={member.active ? 'secondary' : 'outline'}>{member.active ? 'Activo' : 'Desactivado'}</Badge>
  )
}

export function MemberList({ members, currentUserId, busy, onChangeRole, onAction }: Props) {
  const isMobile = useIsMobile()

  if (isMobile) {
    return (
      <ul className="space-y-3">
        {members.map((member) => (
          <li key={member.id} className="space-y-3 rounded-surface border bg-card p-3 shadow-card">
            <div>
              <p className="font-medium">{member.name}</p>
              <p className="break-all text-sm text-muted-foreground">{member.email}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Badge variant="secondary">{ROLE_LABEL[member.role]}</Badge>
              <StatusBadge member={member} />
            </div>
            <MemberActions
              member={member}
              isSelf={member.id === currentUserId}
              disabled={busy}
              onChangeRole={onChangeRole}
              onAction={onAction}
            />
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
            <TableHead>Nombre</TableHead>
            <TableHead>Correo</TableHead>
            <TableHead>Rol</TableHead>
            <TableHead>Estado</TableHead>
            <TableHead>Último acceso</TableHead>
            <TableHead>Acciones</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {members.map((member) => (
            <TableRow key={member.id}>
              <TableCell className="font-medium">{member.name}</TableCell>
              <TableCell>{member.email}</TableCell>
              <TableCell>{ROLE_LABEL[member.role]}</TableCell>
              <TableCell>
                <StatusBadge member={member} />
              </TableCell>
              <TableCell>{formatDateTime(member.lastLoginAt)}</TableCell>
              <TableCell>
                <MemberActions
                  member={member}
                  isSelf={member.id === currentUserId}
                  disabled={busy}
                  onChangeRole={onChangeRole}
                  onAction={onAction}
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
