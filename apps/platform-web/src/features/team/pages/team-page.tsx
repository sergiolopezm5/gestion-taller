import { useState } from 'react'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useSession } from '@/features/auth/hooks/use-session'
import { ReauthCancelledError } from '@/features/auth/components/reauth-context'
import type { TeamAction } from '@/features/team/api/team-api'
import { ChangeRoleModal } from '@/features/team/components/change-role-modal'
import { CreateMemberModal } from '@/features/team/components/create-member-modal'
import { MemberList } from '@/features/team/components/member-list'
import { useTeamList, useTeamMutations } from '@/features/team/hooks/use-team'
import type { TeamMember } from '@/features/team/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import { ListPageHeader } from '@/shared/ui/list-page-header'
import { OneTimeSecretDialog } from '@/shared/ui/one-time-secret-dialog'
import { PageContainer } from '@/shared/ui/page-container'
import { EmptyState, ErrorState, LoadingState } from '@/shared/ui/states'
import { useAppAlert } from '@/shared/ui/use-app-alert'

const ACTION_COPY: Record<TeamAction, { title: string; description: (name: string) => string; confirm: string; danger: boolean }> = {
  deactivate: {
    title: 'Desactivar usuario',
    description: (name) => `${name} no podrá iniciar sesión y se cerrarán sus sesiones activas.`,
    confirm: 'Desactivar',
    danger: true,
  },
  reactivate: {
    title: 'Reactivar usuario',
    description: (name) => `${name} podrá volver a iniciar sesión.`,
    confirm: 'Reactivar',
    danger: false,
  },
  'reset-2fa': {
    title: 'Restablecer la verificación en dos pasos',
    description: () => 'Se borra su verificación en dos pasos, se cierran sus sesiones y se genera una contraseña temporal nueva que deberás entregarle.',
    confirm: 'Restablecer 2FA',
    danger: true,
  },
  'revoke-sessions': {
    title: 'Cerrar sesiones',
    description: (name) => `Se cerrarán todas las sesiones abiertas de ${name}.`,
    confirm: 'Cerrar sesiones',
    danger: true,
  },
}

export function TeamPage() {
  const session = useSession()
  const teamQuery = useTeamList()
  const { create, changeRole, action } = useTeamMutations()
  const { confirm, alert } = useAppAlert()

  const [createOpen, setCreateOpen] = useState(false)
  const [roleTarget, setRoleTarget] = useState<TeamMember | null>(null)
  const [createdPassword, setCreatedPassword] = useState<string | null>(null)

  const busy = action.isPending || changeRole.isPending

  const onAction = async (member: TeamMember, type: TeamAction) => {
    const copy = ACTION_COPY[type]
    const accepted = await confirm({
      tone: copy.danger ? 'danger' : 'info',
      title: copy.title,
      description: copy.description(member.name),
      confirmAction: { label: copy.confirm, variant: copy.danger ? 'destructive' : 'default' },
    })
    if (!accepted) return
    try {
      const result = await action.mutateAsync({ id: member.id, action: type })
      if (type === 'reset-2fa' && result?.temporaryPassword) {
        setCreatedPassword(result.temporaryPassword)
      }
    } catch (error) {
      if (error instanceof ReauthCancelledError) return
      await alert({ tone: 'danger', title: 'No se ha podido completar la acción', description: getErrorMessage(error) })
    }
  }

  const onCreate = async (input: Parameters<typeof create.mutateAsync>[0]) => {
    try {
      const result = await create.mutateAsync(input)
      setCreateOpen(false)
      setCreatedPassword(result.temporaryPassword)
    } catch {
      // El error (si no es una cancelación) se muestra dentro del modal.
    }
  }

  const onChangeRole = async (role: Parameters<typeof changeRole.mutateAsync>[0]['role']) => {
    if (!roleTarget) return
    try {
      await changeRole.mutateAsync({ id: roleTarget.id, role })
      setRoleTarget(null)
    } catch {
      // El error se muestra en el modal (changeRole.error).
    }
  }

  return (
    <PageContainer>
      <ListPageHeader
        title="Equipo"
        desktopAction={
          <Button type="button" onClick={() => setCreateOpen(true)}>
            <Plus />
            Añadir usuario
          </Button>
        }
      />
      <div className="mb-4 flex items-center justify-between gap-2">
        <h1 className="text-xl font-semibold tracking-tight">Equipo</h1>
        <Button type="button" className="md:hidden" onClick={() => setCreateOpen(true)}>
          <Plus />
          Añadir usuario
        </Button>
      </div>

      {teamQuery.isPending ? <LoadingState /> : null}
      {teamQuery.isError ? (
        <ErrorState
          message={getErrorMessage(teamQuery.error)}
          action={
            <Button type="button" variant="outline" size="sm" onClick={() => void teamQuery.refetch()}>
              Reintentar
            </Button>
          }
        />
      ) : null}
      {teamQuery.data && teamQuery.data.length === 0 ? (
        <EmptyState title="Todavía no hay usuarios" subtitle="Añade a la primera persona del equipo." />
      ) : null}
      {teamQuery.data && teamQuery.data.length > 0 ? (
        <MemberList
          members={teamQuery.data}
          currentUserId={session.data?.id}
          busy={busy}
          onChangeRole={(member) => {
            changeRole.reset()
            setRoleTarget(member)
          }}
          onAction={(member, type) => void onAction(member, type)}
        />
      ) : null}

      <CreateMemberModal
        key={createOpen ? 'open' : 'closed'}
        open={createOpen}
        onOpenChange={(open) => {
          setCreateOpen(open)
          if (!open) create.reset()
        }}
        isSubmitting={create.isPending}
        errorMessage={create.isError && !(create.error instanceof ReauthCancelledError) ? getErrorMessage(create.error) : undefined}
        onSubmit={(input) => void onCreate(input)}
      />
      <ChangeRoleModal
        member={roleTarget}
        onClose={() => setRoleTarget(null)}
        isSubmitting={changeRole.isPending}
        errorMessage={changeRole.isError && !(changeRole.error instanceof ReauthCancelledError) ? getErrorMessage(changeRole.error) : undefined}
        onSubmit={(role) => void onChangeRole(role)}
      />
      <OneTimeSecretDialog
        open={createdPassword !== null}
        title="Contraseña temporal"
        description="Compártela de forma segura con la persona. No volverá a mostrarse, caduca a las 72 horas y tendrá que cambiarla en su primer acceso."
        values={createdPassword ? [createdPassword] : []}
        onClose={() => setCreatedPassword(null)}
      />
    </PageContainer>
  )
}
