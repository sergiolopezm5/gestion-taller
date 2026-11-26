import { Button } from '@/components/ui/button'
import type { TeamAction } from '@/features/team/api/team-api'
import type { TeamMember } from '@/features/team/model/types'

export function MemberActions({
  member,
  isSelf,
  disabled,
  onChangeRole,
  onAction,
}: {
  member: TeamMember
  isSelf: boolean
  disabled: boolean
  onChangeRole: (member: TeamMember) => void
  onAction: (member: TeamMember, action: TeamAction) => void
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => onChangeRole(member)}>
        Cambiar rol
      </Button>
      {member.active ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || isSelf}
          onClick={() => onAction(member, 'deactivate')}
        >
          Desactivar
        </Button>
      ) : (
        <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => onAction(member, 'reactivate')}>
          Reactivar
        </Button>
      )}
      <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => onAction(member, 'reset-2fa')}>
        Restablecer 2FA
      </Button>
      <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => onAction(member, 'revoke-sessions')}>
        Cerrar sesiones
      </Button>
    </div>
  )
}
