import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import type { Plan } from '@/features/plans/model/types'

/** Selector de plan de un alta: activos, con el predeterminado marcado. SUPPORT lo ve bloqueado. */
export function PlanSelect({
  id,
  value,
  onChange,
  plans,
  defaultPlan,
  loading,
  failed,
  isOwner,
}: {
  id: string
  value: string
  onChange: (value: string) => void
  plans: Plan[]
  defaultPlan: Plan | null
  loading: boolean
  failed: boolean
  isOwner: boolean
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>Plan</Label>
      <Select id={id} value={value} disabled={!isOwner || loading} onChange={(event) => onChange(event.target.value)}>
        {defaultPlan ? null : (
          <option value="">{loading ? 'Cargando planes…' : 'Sin licencia (no hay plan predeterminado)'}</option>
        )}
        {plans.map((plan) => (
          <option key={plan.id} value={plan.id}>
            {plan.name} ({plan.code}){plan.isDefault ? ' · predeterminado' : ''}
          </option>
        ))}
      </Select>
      {failed ? <p className="text-xs text-destructive">No se han podido cargar los planes. Recarga la página.</p> : null}
      {isOwner ? (
        <p className="text-xs text-muted-foreground">
          Elegir un plan distinto del predeterminado te pedirá el código de verificación.
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">Solo el propietario puede elegir otro plan.</p>
      )}
    </div>
  )
}
