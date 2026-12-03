import { useState } from 'react'
import { CommitInput } from '@/features/assistant/components/commit-input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { useWorkOrderServices } from '@/features/assistant/hooks/use-work-order-targets'
import { validateLine } from '@/features/assistant/lib/draft-edits'
import { NO_SERVICE_ID } from '@/features/assistant/lib/target-edits'

const NEW_VALUE = '__new__'

/**
 * Trabajo de una OT para la mano de obra y el material: uno de la OT, «Nuevo trabajo» con su nombre
 * (mano de obra) o «Sin trabajo concreto» (material). Los trabajos salen de `GET /work-orders/:id/services`.
 */
export function JobSelect({
  idPrefix,
  workOrderId,
  serviceId,
  noService,
  newName,
  allowNew,
  allowNone,
  disabled,
  onPickService,
  onCommitNewName,
}: {
  idPrefix: string
  workOrderId: string | null
  /** Trabajo elegido (id), o `null`. */
  serviceId: string | null
  /** Material sin trabajo concreto. */
  noService?: boolean
  /** Nombre del trabajo nuevo ya resuelto, o `null`. */
  newName: string | null
  allowNew?: boolean
  allowNone?: boolean
  disabled?: boolean
  onPickService: (serviceId: string) => void
  onCommitNewName: (name: string) => void
}) {
  const services = useWorkOrderServices(workOrderId)
  const [creating, setCreating] = useState(false)
  const open = creating || (!serviceId && newName !== null)
  const value = open ? NEW_VALUE : noService ? NO_SERVICE_ID : (serviceId ?? '')
  // El backend acepta trabajos de la OT en cualquier estado (como el modo manual).
  const list = services.data ?? []
  const known = !serviceId || list.some((service) => service.id === serviceId)

  return (
    <div className="space-y-2">
      <div className="space-y-1">
        <Label htmlFor={`${idPrefix}-job`} className="text-xs text-muted-foreground">
          Trabajo
        </Label>
        <Select
          id={`${idPrefix}-job`}
          value={value}
          disabled={disabled || !workOrderId || services.isLoading}
          onChange={(event) => {
            const next = event.target.value
            if (next === NEW_VALUE) {
              setCreating(true)
              return
            }
            setCreating(false)
            if (next) onPickService(next)
          }}
        >
          {value === '' ? <option value="">Elige un trabajo…</option> : null}
          {known ? null : <option value={serviceId ?? ''}>Trabajo elegido</option>}
          {list.map((service) => (
            <option key={service.id} value={service.id}>
              {service.name}
            </option>
          ))}
          {allowNone ? <option value={NO_SERVICE_ID}>Sin trabajo concreto</option> : null}
          {allowNew ? <option value={NEW_VALUE}>Nuevo trabajo…</option> : null}
        </Select>
        {services.isError ? (
          <p className="text-xs text-destructive" role="alert">
            No se pudieron cargar los trabajos de la orden. Recarga la página.
          </p>
        ) : null}
      </div>
      {open ? (
        <CommitInput
          id={`${idPrefix}-new-job`}
          label="Nombre del trabajo nuevo"
          value={newName ?? ''}
          maxLength={120}
          disabled={disabled}
          validate={(text) => {
            const result = validateLine(text, 'El nombre del trabajo')
            return result.ok ? null : result.error
          }}
          onCommit={(text) => {
            setCreating(false)
            onCommitNewName(text)
          }}
        />
      ) : null}
    </div>
  )
}
