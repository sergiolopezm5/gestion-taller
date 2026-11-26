import { useState, type FormEvent } from 'react'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { ROLE_LABEL, type TeamRole } from '@/features/auth/model/types'
import { FormField } from '@/shared/ui/form-field'
import { FormModal } from '@/shared/ui/form-modal'

export function CreateMemberModal({
  open,
  onOpenChange,
  isSubmitting,
  errorMessage,
  onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  isSubmitting: boolean
  errorMessage?: string
  onSubmit: (input: { email: string; name: string; role: TeamRole }) => void
}) {
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [role, setRole] = useState<TeamRole>('SUPPORT')

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    onSubmit({ email: email.trim(), name: name.trim(), role })
  }

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title="Añadir a una persona al equipo"
      description="Recibirá una contraseña temporal que verás una sola vez."
      formId="create-member-form"
      submitLabel="Crear usuario"
      submittingLabel="Creando…"
      isSubmitting={isSubmitting}
      submitDisabled={!email.trim() || !name.trim()}
      errorMessage={errorMessage}
    >
      <form id="create-member-form" onSubmit={handleSubmit} className="space-y-4">
        <FormField
          id="member-name"
          label="Nombre"
          required
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <FormField
          id="member-email"
          label="Correo electrónico"
          type="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <div className="space-y-1.5">
          <Label htmlFor="member-role">Rol</Label>
          <Select id="member-role" value={role} onChange={(event) => setRole(event.target.value as TeamRole)}>
            <option value="SUPPORT">{ROLE_LABEL.SUPPORT}</option>
            <option value="OWNER">{ROLE_LABEL.OWNER}</option>
          </Select>
        </div>
      </form>
    </FormModal>
  )
}
