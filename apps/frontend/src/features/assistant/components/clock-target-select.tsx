import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { useWorkOrderLabors, useWorkOrderServices } from '@/features/assistant/hooks/use-work-order-targets'

/**
 * Trabajo y labor donde se ficha, a elegir entre los de la OT. Al cambiar de trabajo, el backend
 * vuelve a elegir la labor; un mecánico solo puede fichar en las labores asignadas a él.
 */
export function ClockTargetSelect({
  idPrefix,
  workOrderId,
  serviceId,
  laborId,
  currentUserId,
  mechanicOnly,
  disabled,
  onPickService,
  onPickLabor,
}: {
  idPrefix: string
  workOrderId: string | null
  serviceId: string | null
  laborId: string | null
  currentUserId: string | null
  /** El usuario es MECHANIC: solo sus labores. */
  mechanicOnly: boolean
  disabled?: boolean
  onPickService: (serviceId: string) => void
  onPickLabor: (laborId: string) => void
}) {
  const services = useWorkOrderServices(workOrderId)
  const labors = useWorkOrderLabors(workOrderId, Boolean(serviceId))
  const serviceList = (services.data ?? []).filter((service) => service.status !== 'DONE' && service.status !== 'CANCELLED')
  const laborList = (labors.data ?? []).filter(
    (labor) =>
      labor.serviceId === serviceId &&
      labor.status !== 'CANCELLED' &&
      (!mechanicOnly || labor.mechanicId === currentUserId),
  )
  const serviceKnown = !serviceId || serviceList.some((service) => service.id === serviceId)
  const laborKnown = !laborId || laborList.some((labor) => labor.id === laborId)

  return (
    <div className="space-y-2">
      <div className="space-y-1">
        <Label htmlFor={`${idPrefix}-service`} className="text-xs text-muted-foreground">
          Trabajo
        </Label>
        <Select
          id={`${idPrefix}-service`}
          value={serviceId ?? ''}
          disabled={disabled || !workOrderId || services.isLoading}
          onChange={(event) => {
            if (event.target.value) onPickService(event.target.value)
          }}
        >
          {serviceId ? null : <option value="">Elige un trabajo…</option>}
          {serviceKnown ? null : <option value={serviceId ?? ''}>Trabajo elegido</option>}
          {serviceList.map((service) => (
            <option key={service.id} value={service.id}>
              {service.name}
            </option>
          ))}
        </Select>
      </div>
      {serviceId && (laborList.length > 0 || laborId) ? (
        <div className="space-y-1">
          <Label htmlFor={`${idPrefix}-labor`} className="text-xs text-muted-foreground">
            Labor
          </Label>
          <Select
            id={`${idPrefix}-labor`}
            value={laborId ?? ''}
            disabled={disabled || labors.isLoading}
            onChange={(event) => {
              if (event.target.value) onPickLabor(event.target.value)
            }}
          >
            {laborId ? null : <option value="">Elige una labor…</option>}
            {laborKnown ? null : <option value={laborId ?? ''}>Labor elegida</option>}
            {laborList.map((labor) => (
              <option key={labor.id} value={labor.id}>
                {labor.name}
              </option>
            ))}
          </Select>
        </div>
      ) : null}
      {services.isError || labors.isError ? (
        <p className="text-xs text-destructive" role="alert">
          No se pudieron cargar los trabajos de la orden. Recarga la página.
        </p>
      ) : null}
    </div>
  )
}
