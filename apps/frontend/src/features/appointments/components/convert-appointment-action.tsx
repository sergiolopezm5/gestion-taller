import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { convertAppointmentToWorkOrderRequest } from '@/features/appointments/api/appointments-api'

export function ConvertAppointmentAction({
  appointmentId,
  disabled,
  onSuccess,
}: {
  appointmentId: string
  disabled?: boolean
  onSuccess?: () => void
}) {
  const [error, setError] = useState<string>()
  const mutation = useMutation({
    mutationFn: () => convertAppointmentToWorkOrderRequest(appointmentId),
    onSuccess: async () => {
      setError(undefined)
      onSuccess?.()
    },
    onError: (err: Error) => setError(err.message),
  })

  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="outline"
        onClick={() => mutation.mutate()}
        disabled={Boolean(disabled || mutation.isPending)}
      >
        {mutation.isPending ? 'Convirtiendo...' : 'Convertir a OT'}
      </Button>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  )
}

