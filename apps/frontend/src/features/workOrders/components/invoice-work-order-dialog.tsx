import type { FormEvent } from 'react'
import { useMutation } from '@tanstack/react-query'
import { AlertTriangle, Info } from 'lucide-react'
import { invoiceWorkOrderRequest } from '@/features/workOrders/api/work-orders-api'
import type { WorkOrderDetail } from '@/features/workOrders/model/types'
import { ResponsiveModal } from '@/shared/ui/responsive-modal'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'

const FORM_ID = 'invoice-work-order-form'

export function InvoiceWorkOrderDialog({
  open,
  onOpenChange,
  order,
  serviceCount,
  partCount,
  laborCount,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  order: WorkOrderDetail
  serviceCount: number
  partCount: number
  laborCount: number
}) {
  const mutation = useMutation({
    mutationFn: () => invoiceWorkOrderRequest(order.id),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.workOrderDetail(order.id) }),
        queryClient.invalidateQueries({ queryKey: ['work-orders'] }),
        queryClient.invalidateQueries({ queryKey: ['documents-work-orders'] }),
        queryClient.invalidateQueries({ queryKey: ['workflow-board'] }),
      ])
      onOpenChange(false)
    },
  })

  const warnings: string[] = []
  if (!order.customer) warnings.push('La orden no tiene cliente asignado.')
  if (!order.vehicle) warnings.push('La orden no tiene vehículo asignado.')
  if (order.status !== 'DONE') warnings.push('La orden todavía no está finalizada.')
  if (serviceCount + partCount + laborCount === 0) {
    warnings.push('La orden no tiene servicios, materiales ni mano de obra.')
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    mutation.mutate()
  }

  return (
    <ResponsiveModal
      open={open}
      onOpenChange={(next) => {
        if (!next) mutation.reset()
        onOpenChange(next)
      }}
      title={`Facturar orden #${order.internalNumber}`}
      description="Genera una factura y bloquea la edición de la orden."
      formId={FORM_ID}
      submitLabel="Facturar orden"
      isSubmitting={mutation.isPending}
      errorMessage={mutation.error ? (mutation.error as Error).message : undefined}
    >
      <form id={FORM_ID} onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            Al facturar, la orden saldrá del workflow y{' '}
            <strong>no se podrá reabrir ni modificar</strong>.
          </p>
        </div>

        {warnings.length > 0 ? (
          <div className="space-y-2 rounded-md border bg-muted/40 p-3">
            <div className="flex items-center gap-2 text-sm font-medium text-foreground">
              <Info className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              Datos incompletos
            </div>
            <ul className="ml-6 list-disc space-y-1 text-sm text-muted-foreground">
              {warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">
              Puedes continuar igualmente; estos datos no son obligatorios por ahora.
            </p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">La orden está lista para facturar.</p>
        )}
      </form>
    </ResponsiveModal>
  )
}
