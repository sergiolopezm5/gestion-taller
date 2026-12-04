import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { useCapacityResources } from '@/features/planning/hooks/use-planning'

const PICK_VALUE = '__pick__'

/**
 * Selector de mecánico con los planificables del taller. Solo se monta en tarjetas de cita, así
 * que `GET /capacity/resources` solo se pide cuando hay una en pantalla.
 */
export function MechanicSelect({
  id,
  label = 'Mecánico',
  value,
  allowNone,
  onlyIds,
  fallbackLabel,
  unset,
  disabled,
  onChange,
}: {
  id: string
  label?: string
  value: string | null
  /** Permite «Sin asignar» (`null`): crear y mover sí, asignar no. */
  allowNone: boolean
  /** Limita la lista (la duda del backend trae solo los que coinciden con lo dicho). */
  onlyIds?: string[]
  /** Nombre a mostrar si el mecánico elegido no está en la lista. */
  fallbackLabel?: string | null
  /** Falta elegir (duda abierta): no aparenta «Sin asignar», que pasa a ser una elección más. */
  unset?: boolean
  disabled?: boolean
  onChange: (mechanicId: string | null) => void
}) {
  const resources = useCapacityResources()
  const all = resources.data?.mechanics ?? []
  const mechanics = onlyIds && onlyIds.length > 0 ? all.filter((mechanic) => onlyIds.includes(mechanic.id)) : all
  const known = value === null || mechanics.some((mechanic) => mechanic.id === value)

  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </Label>
      <Select
        id={id}
        value={unset ? PICK_VALUE : (value ?? '')}
        disabled={disabled || resources.isLoading}
        onChange={(event) => {
          if (event.target.value !== PICK_VALUE) onChange(event.target.value || null)
        }}
      >
        {unset ? <option value={PICK_VALUE}>Elige el mecánico…</option> : null}
        {allowNone ? <option value="">Sin asignar</option> : value === null ? <option value="">Elige un mecánico…</option> : null}
        {known ? null : <option value={value ?? ''}>{fallbackLabel ?? 'Mecánico elegido'}</option>}
        {mechanics.map((mechanic) => (
          <option key={mechanic.id} value={mechanic.id}>
            {mechanic.name}
          </option>
        ))}
      </Select>
      {resources.isError ? (
        <p className="text-xs text-destructive" role="alert">
          No se pudo cargar la lista de mecánicos. Recarga la página.
        </p>
      ) : null}
    </div>
  )
}
