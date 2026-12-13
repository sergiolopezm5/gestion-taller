import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Form, FormControl, FormField, FormItem, FormMessage } from '@/components/ui/form'
import { Select } from '@/components/ui/select'
import { convertPurchaseRequestRequest } from '@/features/purchaseRequests/api/purchase-requests-api'
import {
  convertRequestFormSchema,
  type ConvertRequestFormValues,
} from '@/features/purchaseRequests/model/convert-request-form-schema'
import type { PurchaseRequest } from '@/features/purchaseRequests/model/types'
import { getSuppliersRequest } from '@/features/suppliers/api/suppliers-api'
import { queryKeys } from '@/shared/api/query-keys'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { formSubmitHandler } from '@/shared/forms/submit'
import { FormModal } from '@/shared/ui/form-modal'

const FORM_ID = 'convert-request-form'

/** Convierte las líneas pendientes de una solicitud en pedidos: uno por proveedor. */
export function ConvertPurchaseRequestDialog({
  request,
  onClose,
}: {
  request: PurchaseRequest | null
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [serverMessage, setServerMessage] = useState<string>()
  const form = useForm<ConvertRequestFormValues>({
    resolver: zodResolver(convertRequestFormSchema),
    defaultValues: { lines: [] },
    mode: 'onTouched',
    shouldFocusError: false,
  })

  const suppliersQuery = useQuery({
    queryKey: queryKeys.suppliers('true'),
    queryFn: () => getSuppliersRequest('true'),
    enabled: Boolean(request),
  })

  const remainingLines = useMemo(() => {
    if (!request) return []
    return request.lines
      .map((line) => ({
        line,
        remaining: Math.max(Number(line.quantity) - Number(line.orderedQuantity), 0),
      }))
      .filter((item) => item.remaining > 0)
  }, [request])

  useEffect(() => {
    if (!request) return
    form.reset({ lines: remainingLines.map(({ line }) => ({ purchaseRequestLineId: line.id, supplierId: '' })) })
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setServerMessage(undefined)
  }, [form, request, remainingLines])

  const mutation = useMutation({
    mutationFn: (values: ConvertRequestFormValues) =>
      convertPurchaseRequestRequest(request!.id, {
        lines: remainingLines.map(({ line, remaining }, index) => ({
          purchaseRequestLineId: line.id,
          quantity: String(remaining),
          materialId: line.materialId ?? undefined,
          nameSnapshot: line.description,
          supplierId: values.lines[index].supplierId || undefined,
        })),
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.purchaseRequests }),
        queryClient.invalidateQueries({ queryKey: queryKeys.purchaseOrders }),
      ])
      onClose()
    },
  })

  const submit = formSubmitHandler(form, async (values) => {
    setServerMessage(undefined)
    try {
      await mutation.mutateAsync(values)
    } catch (error) {
      setServerMessage(applyServerErrors(form, error))
      void focusFirstError(document.getElementById(FORM_ID))
    }
  })

  return (
    <FormModal
      open={Boolean(request)}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title="Convertir solicitud a pedido(s)"
      description="Asigna proveedor por línea. Se creará un pedido distinto por cada proveedor."
      formId={FORM_ID}
      submitLabel="Crear pedido(s)"
      isSubmitting={mutation.isPending}
      submitDisabled={remainingLines.length === 0}
      errorMessage={serverMessage}
      isDirty={form.formState.isDirty}
      maxWidthClassName="sm:max-w-5xl"
    >
      <Form {...form}>
        <form id={FORM_ID} noValidate className="space-y-4" onSubmit={submit}>
          <div className="overflow-hidden rounded-xl border">
            <div className="hidden grid-cols-[1fr_2fr_1fr_2fr] gap-3 bg-muted/40 px-3 py-2 text-left text-sm font-medium md:grid">
              <span>Referencia</span>
              <span>Material</span>
              <span>Cantidad pendiente</span>
              <span>Proveedor</span>
            </div>
            <div className="divide-y">
              {remainingLines.map(({ line, remaining }, index) => (
                <div
                  key={line.id}
                  className="grid gap-2 px-3 py-3 text-sm md:grid-cols-[1fr_2fr_1fr_2fr] md:items-start md:gap-3 md:py-2"
                >
                  <p className="text-xs text-muted-foreground md:text-sm md:text-foreground">
                    <span className="md:hidden">Referencia: </span>
                    {line.estimatedReference ?? '-'}
                  </p>
                  <p className="font-medium">{line.description}</p>
                  <p>
                    <span className="text-muted-foreground md:hidden">Pendiente: </span>
                    {remaining}
                  </p>
                  <FormField
                    name={`lines.${index}.supplierId`}
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <Select {...field} aria-label={`Proveedor de ${line.description}`}>
                            <option value="">Sin proveedor</option>
                            {(suppliersQuery.data ?? []).map((supplier) => (
                              <option key={supplier.id} value={supplier.id}>
                                {supplier.name}
                              </option>
                            ))}
                          </Select>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
              ))}
            </div>
          </div>
        </form>
      </Form>
    </FormModal>
  )
}
