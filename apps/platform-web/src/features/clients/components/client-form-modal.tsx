import { useState, type FormEvent } from 'react'
import type { Client, ClientInput } from '@/features/clients/model/types'
import { FormField } from '@/shared/ui/form-field'
import { FormModal } from '@/shared/ui/form-modal'

/** Vacío = no se envía; si había un valor y se borra, se envía null para limpiarlo. */
function optional(value: string, original?: string | null): string | null | undefined {
  const trimmed = value.trim()
  if (trimmed) return trimmed
  return original ? null : undefined
}

/** Alta (client = null) y edición de un cliente. Se monta solo mientras está abierto. */
export function ClientFormModal({
  client,
  onClose,
  isSubmitting,
  errorMessage,
  onSubmit,
}: {
  client: Client | null
  onClose: () => void
  isSubmitting: boolean
  errorMessage?: string
  onSubmit: (input: ClientInput) => void
}) {
  const [name, setName] = useState(client?.name ?? '')
  const [taxId, setTaxId] = useState(client?.taxId ?? '')
  const [contactName, setContactName] = useState(client?.contactName ?? '')
  const [contactEmail, setContactEmail] = useState(client?.contactEmail ?? '')
  const [contactPhone, setContactPhone] = useState(client?.contactPhone ?? '')
  const [notes, setNotes] = useState(client?.notes ?? '')

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    onSubmit({
      name: name.trim(),
      taxId: optional(taxId, client?.taxId),
      contactName: optional(contactName, client?.contactName),
      contactEmail: optional(contactEmail, client?.contactEmail),
      contactPhone: optional(contactPhone, client?.contactPhone),
      notes: optional(notes, client?.notes),
    })
  }

  return (
    <FormModal
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={client ? 'Editar cliente' : 'Nuevo cliente'}
      formId="client-form"
      submitLabel={client ? 'Guardar cliente' : 'Crear cliente'}
      submittingLabel="Guardando…"
      isSubmitting={isSubmitting}
      submitDisabled={!name.trim()}
      errorMessage={errorMessage}
    >
      <form id="client-form" onSubmit={handleSubmit} className="space-y-4">
        <FormField id="client-name" label="Nombre" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
        <FormField
          id="client-tax-id"
          label="NIF/CIF"
          hint="Opcional. Si ya existe otro cliente con el mismo NIF/CIF se te avisará, pero podrás guardar."
          value={taxId}
          onChange={(e) => setTaxId(e.target.value)}
        />
        <FormField id="client-contact-name" label="Persona de contacto" maxLength={120} value={contactName} onChange={(e) => setContactName(e.target.value)} />
        <FormField id="client-contact-email" label="Correo de contacto" type="email" maxLength={254} value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} />
        <FormField id="client-contact-phone" label="Teléfono de contacto" type="tel" value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} />
        <FormField id="client-notes" label="Notas" maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </form>
    </FormModal>
  )
}
