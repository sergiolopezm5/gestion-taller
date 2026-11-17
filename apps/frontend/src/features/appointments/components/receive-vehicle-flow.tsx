import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import {
  getAppointmentRequest,
  receiveAppointmentVehicleRequest,
} from '@/features/appointments/api/appointments-api'
import { ReceiveVehicleDialog } from '@/features/appointments/components/receive-vehicle-dialog'
import type { ReceiveVehicleDto } from '@/features/appointments/model/types'
import { getCustomersRequest } from '@/features/customers/api/customers-api'
import { invalidatePlanning } from '@/features/planning/hooks/use-planning'
import { getVehiclesRequest } from '@/features/vehicles/api/vehicles-api'
import { invalidateWorkOrderLifecycle } from '@/features/workOrders/hooks/use-work-order-lifecycle'
import { getErrorMessage } from '@/shared/api/http-client'
import { queryKeys } from '@/shared/api/query-keys'

/** Recibir el vehículo de una cita (carga lo necesario y muestra el diálogo). */
export function ReceiveVehicleFlow({
  appointmentId,
  onClose,
  onReceived,
}: {
  appointmentId: string | null
  onClose: () => void
  onReceived?: (workOrderId: string | null) => void
}) {
  const [error, setError] = useState<string>()
  const open = Boolean(appointmentId)
  const appointmentQuery = useQuery({
    queryKey: queryKeys.appointment(appointmentId ?? ''),
    queryFn: () => getAppointmentRequest(appointmentId!),
    enabled: open,
  })
  const customersQuery = useQuery({ queryKey: queryKeys.customers(), queryFn: () => getCustomersRequest(), enabled: open })
  const vehiclesQuery = useQuery({ queryKey: queryKeys.vehicles(), queryFn: () => getVehiclesRequest(), enabled: open })
  const mutation = useMutation({
    mutationFn: (payload: ReceiveVehicleDto) => receiveAppointmentVehicleRequest(appointmentId!, payload),
    onSuccess: async () => {
      await Promise.all([invalidatePlanning(), invalidateWorkOrderLifecycle()])
    },
  })

  return (
    <ReceiveVehicleDialog
      open={open}
      appointment={appointmentQuery.data}
      customers={customersQuery.data ?? []}
      vehicles={vehiclesQuery.data ?? []}
      isSubmitting={mutation.isPending}
      errorMessage={error}
      onOpenChange={(next) => {
        if (!next) {
          setError(undefined)
          onClose()
        }
      }}
      onSubmit={async (payload) => {
        setError(undefined)
        try {
          const result = await mutation.mutateAsync(payload)
          onReceived?.(result.workOrderId)
          onClose()
        } catch (nextError) {
          setError(getErrorMessage(nextError))
        }
      }}
    />
  )
}
