import { useState, type FormEvent } from 'react'
import { ClientSelect } from '@/features/clients/components/client-select'
import type { TenantInput } from '@/features/tenants/model/types'
import { FormField } from '@/shared/ui/form-field'
import { FormModal } from '@/shared/ui/form-modal'

/** Alta de un taller en la instancia SaaS, o cambio de nombre si se pasa `rename`. */
export function TenantFormModal({
  rename,
  onClose,
  isSubmitting,
  errorMessage,
  onSubmit,
}: {
  rename?: { name: string }
  onClose: () => void
  isSubmitting: boolean
  errorMessage?: string
  onSubmit: (input: TenantInput) => void
}) {
  const [name, setName] = useState(rename?.name ?? '')
  const [clientId, setClientId] = useState('')
  const [ownerEmail, setOwnerEmail] = useState('')

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    onSubmit({ name: name.trim(), clientId, ownerEmail: ownerEmail.trim() })
  }

  return (
    <FormModal
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={rename ? 'Cambiar nombre del taller' : 'Nuevo taller'}
      description={rename ? 'El correo del SUPERADMIN no se puede cambiar.' : 'Se mostrará una sola vez el código de activación para el SUPERADMIN.'}
      formId="tenant-form"
      submitLabel={rename ? 'Guardar nombre' : 'Crear taller'}
      submittingLabel="Guardando…"
      isSubmitting={isSubmitting}
      submitDisabled={!name.trim() || (!rename && (!clientId || !ownerEmail.trim()))}
      errorMessage={errorMessage}
    >
      <form id="tenant-form" onSubmit={handleSubmit} className="space-y-4">
        <FormField id="tenant-name" label="Nombre del taller" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
        {rename ? null : (
          <>
            <ClientSelect id="tenant-client" value={clientId} onChange={setClientId} />
            <FormField
              id="tenant-owner-email"
              label="Correo del SUPERADMIN"
              type="email"
              required
              maxLength={254}
              hint="Quien activará el taller con el código."
              value={ownerEmail}
              onChange={(e) => setOwnerEmail(e.target.value)}
            />
          </>
        )}
      </form>
    </FormModal>
  )
}
