import { CommitInput } from '@/features/assistant/components/commit-input'
import { LIMITS, validateContactName, validateContactPhone } from '@/features/assistant/lib/draft-edits'

/** Nombre y teléfono de contacto (opcionales) de una OT o cita sin cliente: se envían al salir del campo. */
export function ContactFields({
  idPrefix,
  name,
  phone,
  disabled,
  onCommitName,
  onCommitPhone,
}: {
  idPrefix: string
  name: string
  phone: string
  disabled?: boolean
  onCommitName: (name: string) => void
  onCommitPhone: (phone: string) => void
}) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <CommitInput
        id={`${idPrefix}-contact-name`}
        label="Nombre de contacto (opcional)"
        value={name}
        maxLength={LIMITS.maxContactName}
        disabled={disabled}
        validate={(text) => {
          const result = validateContactName(text)
          return result.ok ? null : result.error
        }}
        onCommit={onCommitName}
      />
      <CommitInput
        id={`${idPrefix}-contact-phone`}
        label="Teléfono de contacto (opcional)"
        value={phone}
        inputMode="tel"
        maxLength={LIMITS.maxContactPhone}
        disabled={disabled}
        validate={(text) => {
          const result = validateContactPhone(text)
          return result.ok ? null : result.error
        }}
        onCommit={onCommitPhone}
      />
    </div>
  )
}
