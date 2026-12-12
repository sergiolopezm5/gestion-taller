import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { useMutation, useQuery } from '@tanstack/react-query'
import { AlertTriangle, Info } from 'lucide-react'
import { invoiceWorkOrderRequest } from '@/features/workOrders/api/work-orders-api'
import type { WorkOrderDetail } from '@/features/workOrders/model/types'
import { Form } from '@/components/ui/form'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { formSubmitHandler } from '@/shared/forms/submit'
import { ResponsiveModal } from '@/shared/ui/responsive-modal'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { getTimeEntriesRequest } from '@/features/timeEntries/api/time-entries-api'
import { getTimeEntryUserLabel } from '@/features/timeEntries/lib/time-entry-display'
import { formatClock } from '@/shared/lib/date-time'

const FORM_ID = 'invoice-work-order-form'

/** Facturar no pide datos: el esquema vacío mantiene el patrón (banner del servidor y foco). */
const invoiceFormSchema = z.object({})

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
  const activeEntriesQuery = useQuery({
    queryKey: queryKeys.workOrderActiveTimeEntries(order.id),
    queryFn: () => getTimeEntriesRequest({ workOrderId: order.id, active: 'true' }),
    enabled: open,
  })
  const activeEntries = activeEntriesQuery.data ?? []

  const form = useForm<Record<string, never>>({
    resolver: zodResolver(invoiceFormSchema),
    defaultValues: {},
    mode: 'onTouched',
    shouldFocusError: false,
  })
  const [errorMessage, setErrorMessage] = useState<string>()

  const mutation = useMutation({
    mutationFn: () => invoiceWorkOrderRequest(order.id),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.workOrderDetail(order.id) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.timeEntriesAll }),
        queryClient.invalidateQueries({ queryKey: queryKeys.workOrderServices(order.id) }),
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

  const handleSubmit = formSubmitHandler(form, async () => {
    setErrorMessage(undefined)
    try {
      await mutation.mutateAsync()
    } catch (error) {
      setErrorMessage(applyServerErrors(form, error))
    }
  })

  return (
    <ResponsiveModal
      open={open}
      onOpenChange={(next) => {
        if (!next) setErrorMessage(undefined)
        onOpenChange(next)
      }}
      title={`Facturar orden #${order.internalNumber}`}
      description="Genera una factura y bloquea la edición de la orden."
      formId={FORM_ID}
      submitLabel="Facturar orden"
      isSubmitting={mutation.isPending}
      errorMessage={errorMessage}
    >
      <Form {...form}>
      <form id={FORM_ID} noValidate onSubmit={handleSubmit} className="space-y-4">
          <div className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-sm text-foreground">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
            <p>
              Al facturar, la orden saldrá del workflow y{' '}
              <strong>no se podrá reabrir ni modificar</strong>.
            </p>
          </div>

          {activeEntries.length > 0 ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-sm text-foreground"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
              <p>
                {activeEntries.length === 1 ? 'Hay 1 fichaje en marcha' : `Hay ${activeEntries.length} fichajes en marcha`}{' '}
                ({activeEntries
                  .map((entry) => `${getTimeEntryUserLabel(entry)} · desde ${formatClock(entry.startedAt)}`)
                  .join(', ')}
                ). {activeEntries.length === 1 ? 'Se cerrará' : 'Se cerrarán'} al facturar.
              </p>
            </div>
          ) : null}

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
      </Form>
    </ResponsiveModal>
  )
}
