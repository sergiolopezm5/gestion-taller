import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { useFieldArray, useForm, useWatch } from 'react-hook-form'
import { Form, TextFormField } from '@/components/ui/form'
import { getGoodsReceiptsRequest } from '@/features/goodsReceipts/api/goods-receipts-api'
import { PURCHASING_LIMITS as L } from '@/features/purchaseOrders/model/limits'
import {
  createSupplierInvoiceRequest,
  updateSupplierInvoiceRequest,
} from '@/features/supplierInvoices/api/supplier-invoices-api'
import { SupplierInvoiceHeaderFields } from '@/features/supplierInvoices/components/supplier-invoice-header-fields'
import { SupplierInvoiceLinesEditor } from '@/features/supplierInvoices/components/supplier-invoice-lines-editor'
import { SupplierInvoiceReceiptsField } from '@/features/supplierInvoices/components/supplier-invoice-receipts-field'
import { SupplierInvoiceTotalsFields } from '@/features/supplierInvoices/components/supplier-invoice-totals-fields'
import {
  buildInvoiceLinesFromReceipts,
  buildSupplierInvoicePayload,
  canApplyStockFor,
  computedTotals,
  mapSupplierInvoiceServerPath,
  supplierInvoiceDefaults,
  supplierInvoiceFormSchema,
  type SupplierInvoiceFormValues,
} from '@/features/supplierInvoices/model/supplier-invoice-form-schema'
import type { SupplierInvoice } from '@/features/supplierInvoices/model/types'
import { getSuppliersRequest } from '@/features/suppliers/api/suppliers-api'
import { queryKeys } from '@/shared/api/query-keys'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { formSubmitHandler } from '@/shared/forms/submit'
import { FormModal } from '@/shared/ui/form-modal'
import { useAppAlert } from '@/shared/ui/use-app-alert'

const FORM_ID = 'supplier-invoice-form'

export function SupplierInvoiceEditorDialog({
  open,
  canWrite,
  invoice,
  onOpenChange,
}: {
  open: boolean
  canWrite: boolean
  invoice?: SupplierInvoice | null
  onOpenChange: (open: boolean) => void
}) {
  const queryClient = useQueryClient()
  const { confirm } = useAppAlert()
  const initialValues = useMemo(() => supplierInvoiceDefaults(invoice), [invoice])
  const form = useForm<SupplierInvoiceFormValues>({
    resolver: zodResolver(supplierInvoiceFormSchema),
    defaultValues: initialValues,
    mode: 'onTouched',
    shouldFocusError: false,
  })
  const linesArray = useFieldArray({ control: form.control, name: 'lines' })
  const [serverMessage, setServerMessage] = useState<string>()

  useEffect(() => {
    if (!open) return
    form.reset(initialValues)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setServerMessage(undefined)
  }, [open, initialValues, form])

  const suppliersQuery = useQuery({
    queryKey: queryKeys.suppliers('true'),
    queryFn: () => getSuppliersRequest('true'),
    enabled: open,
  })
  const goodsReceiptsQuery = useQuery({
    queryKey: queryKeys.goodsReceipts,
    queryFn: getGoodsReceiptsRequest,
    enabled: open,
  })

  const [supplierId, goodsReceiptIds = [], lines = []] = useWatch({
    control: form.control,
    name: ['supplierId', 'goodsReceiptIds', 'lines'],
  })
  const availableReceipts = useMemo(
    () => (goodsReceiptsQuery.data ?? []).filter((receipt) => !!supplierId && receipt.supplierId === supplierId),
    [supplierId, goodsReceiptsQuery.data],
  )
  const hasLines = lines.length > 0
  const totals = useMemo(() => computedTotals(lines), [lines])
  const canApplyStock = canApplyStockFor({ lines, goodsReceiptIds })

  useEffect(() => {
    if (!canApplyStock && form.getValues('applyStock')) form.setValue('applyStock', false)
  }, [canApplyStock, form])

  const mutation = useMutation({
    mutationFn: (values: SupplierInvoiceFormValues) => {
      const linesChanged = JSON.stringify(values.lines) !== JSON.stringify(initialValues.lines)
      const payload = buildSupplierInvoicePayload(values, { isEditing: Boolean(invoice), linesChanged })
      return invoice ? updateSupplierInvoiceRequest(invoice.id, payload) : createSupplierInvoiceRequest(payload)
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.supplierInvoices })
      await queryClient.invalidateQueries({ queryKey: queryKeys.goodsReceipts })
      onOpenChange(false)
    },
  })

  const applyReceiptSelection = (selectedIds: string[]) => {
    linesArray.replace(buildInvoiceLinesFromReceipts(goodsReceiptsQuery.data ?? [], selectedIds))
    form.setValue('goodsReceiptIds', selectedIds, { shouldDirty: true })
    form.setValue('applyStock', false, { shouldDirty: true })
  }

  const toggleReceipt = async (receiptId: string, checked: boolean) => {
    const selectedIds = checked
      ? Array.from(new Set([...goodsReceiptIds, receiptId]))
      : goodsReceiptIds.filter((id) => id !== receiptId)
    if (hasLines) {
      const approved = await confirm({
        tone: 'warning',
        title: 'Reemplazar líneas de factura',
        description: 'Cambiar los albaranes seleccionados reemplazará todas las líneas actuales de la factura.',
        confirmAction: { label: 'Reemplazar líneas' },
      })
      if (!approved) return
    }
    applyReceiptSelection(selectedIds)
  }

  const changeSupplier = async (nextSupplierId: string) => {
    if (nextSupplierId === supplierId) return
    if (hasLines || goodsReceiptIds.length > 0) {
      const approved = await confirm({
        tone: 'warning',
        title: 'Cambiar proveedor',
        description:
          'Cambiar proveedor limpiará albaranes seleccionados y líneas de factura para evitar inconsistencias.',
        confirmAction: { label: 'Cambiar proveedor' },
      })
      if (!approved) return
      linesArray.replace([])
      form.setValue('applyStock', false, { shouldDirty: true })
    }
    form.setValue('goodsReceiptIds', [], { shouldDirty: true })
    form.setValue('supplierId', nextSupplierId, { shouldDirty: true, shouldValidate: true })
  }

  const submit = formSubmitHandler(form, async (values) => {
    setServerMessage(undefined)
    try {
      await mutation.mutateAsync(values)
    } catch (error) {
      setServerMessage(applyServerErrors(form, error, mapSupplierInvoiceServerPath))
      void focusFirstError(document.getElementById(FORM_ID))
    }
  })

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title={invoice ? 'Editar factura de proveedor' : 'Nueva factura de proveedor'}
      description="Selecciona albaranes para copiar líneas automáticamente. Luego ajusta lo necesario según la factura física."
      formId={FORM_ID}
      submitLabel={invoice ? 'Guardar cambios' : 'Crear factura'}
      isSubmitting={mutation.isPending}
      submitDisabled={!canWrite}
      errorMessage={serverMessage}
      isDirty={form.formState.isDirty}
      maxWidthClassName="sm:max-w-6xl"
    >
      <Form {...form}>
        <form id={FORM_ID} noValidate className="space-y-4" onSubmit={submit}>
          <SupplierInvoiceHeaderFields
            suppliers={suppliersQuery.data ?? []}
            onSupplierChange={(next) => void changeSupplier(next)}
          />
          <SupplierInvoiceReceiptsField
            supplierId={supplierId}
            receipts={availableReceipts}
            onToggle={(receiptId, checked) => void toggleReceipt(receiptId, checked)}
          />
          <TextFormField name="notes" label="Notas" multiline rows={3} max={L.notes} />
          <SupplierInvoiceLinesEditor array={linesArray} />
          <SupplierInvoiceTotalsFields hasLines={hasLines} canApplyStock={canApplyStock} totals={totals} />
        </form>
      </Form>
    </FormModal>
  )
}
