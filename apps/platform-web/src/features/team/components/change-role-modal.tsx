import { useState, type FormEvent } from 'react'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { ROLE_LABEL, type TeamRole } from '@/features/auth/model/types'
import type { TeamMember } from '@/features/team/model/types'
import { FormModal } from '@/shared/ui/form-modal'

export function ChangeRoleModal({
  member,
  onClose,
  isSubmitting,
  errorMessage,
  onSubmit,
}: {
  member: TeamMember | null
  onClose: () => void
  isSubmitting: boolean
  errorMessage?: string
  onSubmit: (role: TeamRole) => void
}) {
  if (!member) return null
  return (
    <ChangeRoleForm
      key={member.id}
      member={member}
      onClose={onClose}
      isSubmitting={isSubmitting}
      errorMessage={errorMessage}
      onSubmit={onSubmit}
    />
  )
}

function ChangeRoleForm({
  member,
  onClose,
  isSubmitting,
  errorMessage,
  onSubmit,
}: {
  member: TeamMember
  onClose: () => void
  isSubmitting: boolean
  errorMessage?: string
  onSubmit: (role: TeamRole) => void
}) {
  const [role, setRole] = useState<TeamRole>(member.role)

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    onSubmit(role)
  }

  return (
    <FormModal
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title="Cambiar rol"
      description={`Rol de ${member.name}`}
      formId="change-role-form"
      submitLabel="Guardar rol"
      submittingLabel="Guardando…"
      isSubmitting={isSubmitting}
      submitDisabled={role === member.role}
      errorMessage={errorMessage}
    >
      <form id="change-role-form" onSubmit={handleSubmit} className="space-y-1.5">
        <Label htmlFor="change-role-select">Rol</Label>
        <Select
          id="change-role-select"
          value={role}
          onChange={(event) => setRole(event.target.value as TeamRole)}
        >
          <option value="SUPPORT">{ROLE_LABEL.SUPPORT}</option>
          <option value="OWNER">{ROLE_LABEL.OWNER}</option>
        </Select>
      </form>
    </FormModal>
  )
}
