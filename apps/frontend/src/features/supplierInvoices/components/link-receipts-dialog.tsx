import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Form, FormControl, FormField, FormItem, FormMessage } from '@/components/ui/form'
import type { GoodsReceipt } from '@/features/goodsReceipts/model/types'
import { linkSupplierInvoiceReceiptsRequest } from '@/features/supplierInvoices/api/supplier-invoices-api'
import {
  linkReceiptsFormSchema,
  type LinkReceiptsFormValues,
} from '@/features/supplierInvoices/model/link-receipts-form-schema'
import type { SupplierInvoice } from '@/features/supplierInvoices/model/types'
import { queryKeys } from '@/shared/api/query-keys'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { formSubmitHandler } from '@/shared/forms/submit'
import { FormModal } from '@/shared/ui/form-modal'

const FORM_ID = 'link-receipts-form'

export function LinkReceiptsDialog({
  open,
  canWrite,
  invoice,
  receipts,
  onOpenChange,
}: {
  open: boolean
  canWrite: boolean
  invoice: SupplierInvoice | null
  receipts: GoodsReceipt[]
  onOpenChange: (open: boolean) => void
}) {
  const queryClient = useQueryClient()
  const form = useForm<LinkReceiptsFormValues>({
    resolver: zodResolver(linkReceiptsFormSchema),
    defaultValues: { goodsReceiptIds: [] },
    mode: 'onTouched',
    shouldFocusError: false,
  })
  const [serverMessage, setServerMessage] = useState<string>()

  useEffect(() => {
    if (!open) return
    form.reset({ goodsReceiptIds: [] })
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setServerMessage(undefined)
  }, [open, form])

  const available = useMemo(
    () => receipts.filter((receipt) => !invoice || receipt.supplierId === invoice.supplierId),
    [invoice, receipts],
  )

  const mutation = useMutation({
    mutationFn: (values: LinkReceiptsFormValues) => {
      if (!invoice) throw new Error('Selecciona una factura antes de vincular albaranes.')
      return linkSupplierInvoiceReceiptsRequest(invoice.id, { goodsReceiptIds: values.goodsReceiptIds })
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.supplierInvoices }),
        queryClient.invalidateQueries({ queryKey: queryKeys.goodsReceipts }),
      ])
      onOpenChange(false)
    },
  })

  const submit = formSubmitHandler(form, async (values) => {
    setServerMessage(undefined)
    try {
      await mutation.mutateAsync(values)
    } catch (error) {
      setServerMessage(applyServerErrors(form, error, (path) => (path.startsWith('goodsReceiptIds.') ? 'goodsReceiptIds' : undefined)))
      void focusFirstError(document.getElementById(FORM_ID))
    }
  })

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title="Vincular albaranes"
      description="Solo se muestran albaranes del mismo proveedor para evitar errores."
      formId={FORM_ID}
      submitLabel="Vincular"
      isSubmitting={mutation.isPending}
      submitDisabled={!canWrite || !invoice || available.length === 0}
      errorMessage={serverMessage}
      isDirty={form.formState.isDirty}
      maxWidthClassName="sm:max-w-3xl"
    >
      <Form {...form}>
        <form id={FORM_ID} noValidate className="space-y-3" onSubmit={submit}>
          {available.length > 0 ? (
            <FormField
              name="goodsReceiptIds"
              render={({ field }) => {
                const selected: string[] = field.value ?? []
                return (
                  <FormItem>
                    <FormControl>
                      <div
                        role="group"
                        aria-label="Albaranes disponibles"
                        tabIndex={-1}
                        className="space-y-3 rounded-lg outline-none"
                      >
                        {available.map((receipt) => (
                          <label key={receipt.id} className="flex min-h-11 items-start gap-3 rounded-lg border p-3 text-sm">
                            <input
                              type="checkbox"
                              className="mt-0.5 h-4 w-4"
                              checked={selected.includes(receipt.id)}
                              onChange={(event) => {
                                field.onChange(
                                  event.target.checked
                                    ? [...selected, receipt.id]
                                    : selected.filter((id) => id !== receipt.id),
                                )
                              }}
                              onBlur={field.onBlur}
                            />
                            <div>
                              <p className="font-medium">{receipt.internalNumber}</p>
                              <p className="text-xs text-muted-foreground">
                                {receipt.supplierDeliveryNoteNumber ?? '-'} · {receipt.lines.length} líneas
                              </p>
                            </div>
                          </label>
                        ))}
                      </div>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )
              }}
            />
          ) : (
            <p className="text-sm text-muted-foreground">No hay albaranes compatibles para esta factura.</p>
          )}
        </form>
      </Form>
    </FormModal>
  )
}
