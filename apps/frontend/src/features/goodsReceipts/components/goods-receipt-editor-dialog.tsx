import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { Controller, useForm, useWatch } from 'react-hook-form'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  TextFormField,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import {
  createGoodsReceiptRequest,
  getGoodsReceiptRequest,
  updateGoodsReceiptRequest,
} from '@/features/goodsReceipts/api/goods-receipts-api'
import { GoodsReceiptLinesEditor } from '@/features/goodsReceipts/components/goods-receipt-lines-editor'
import {
  GOODS_RECEIPT_LINE_FIELDS,
  goodsReceiptCreatePayload,
  goodsReceiptFormDefaults,
  goodsReceiptFormSchema,
  goodsReceiptUpdatePayload,
  mapGoodsReceiptServerPath,
  receiptLinesFromOrder,
  type GoodsReceiptFormValues,
} from '@/features/goodsReceipts/model/goods-receipt-form-schema'
import type { GoodsReceipt } from '@/features/goodsReceipts/model/types'
import { getPurchaseOrdersRequest } from '@/features/purchaseOrders/api/purchase-orders-api'
import { PURCHASING_LIMITS as L } from '@/features/purchaseOrders/model/limits'
import { readLineErrors } from '@/features/purchaseOrders/model/line-fields'
import { getSuppliersRequest } from '@/features/suppliers/api/suppliers-api'
import { queryKeys } from '@/shared/api/query-keys'
import { hasDirtyFields } from '@/shared/forms/dirty-fields'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { formSubmitHandler } from '@/shared/forms/submit'
import { FormModal } from '@/shared/ui/form-modal'

const FORM_ID = 'goods-receipt-form'

export function GoodsReceiptEditorDialog({
  open,
  canWrite,
  receipt,
  initialPurchaseOrderId,
  onOpenChange,
}: {
  open: boolean
  canWrite: boolean
  receipt?: GoodsReceipt | null
  initialPurchaseOrderId?: string | null
  onOpenChange: (open: boolean) => void
}) {
  const queryClient = useQueryClient()
  const form = useForm<GoodsReceiptFormValues>({
    resolver: zodResolver(goodsReceiptFormSchema),
    defaultValues: goodsReceiptFormDefaults({}),
    mode: 'onTouched',
    shouldFocusError: false,
  })
  const { errors, isDirty, dirtyFields } = form.formState
  const purchaseOrderId = useWatch({ control: form.control, name: 'purchaseOrderId' })
  const supplierId = useWatch({ control: form.control, name: 'supplierId' })
  const [serverMessage, setServerMessage] = useState<string>()
  const lastPrefilledPurchaseOrderId = useRef<string | null>(null)
  /** El pedido lo eligió el usuario (sus líneas son un cambio) y no venía ya elegido al abrir. */
  const orderPickedByUser = useRef(false)
  const receiptId = receipt?.id ?? null
  // En la edición las líneas solo viajan si se tocaron (se lee en el render para que RHF siga los cambios).
  const linesChanged = hasDirtyFields(dirtyFields.lines)

  const receiptDetailQuery = useQuery({
    queryKey: receiptId ? queryKeys.goodsReceiptDetail(receiptId) : ['goods-receipt-detail', 'new'],
    queryFn: () => getGoodsReceiptRequest(receiptId!),
    enabled: open && Boolean(receiptId),
  })
  const sourceReceipt = receiptDetailQuery.data ?? receipt ?? null

  useEffect(() => {
    if (!open) return
    form.reset(goodsReceiptFormDefaults({ receipt: sourceReceipt, initialPurchaseOrderId }))
    lastPrefilledPurchaseOrderId.current = sourceReceipt ? (sourceReceipt.purchaseOrderId ?? null) : null
    orderPickedByUser.current = false
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setServerMessage(undefined)
  }, [form, open, sourceReceipt, initialPurchaseOrderId])

  const suppliersQuery = useQuery({
    queryKey: queryKeys.suppliers('true'),
    queryFn: () => getSuppliersRequest('true'),
    enabled: open,
  })
  const purchaseOrdersQuery = useQuery({
    queryKey: queryKeys.purchaseOrders,
    queryFn: getPurchaseOrdersRequest,
    enabled: open,
  })

  // Al elegir un pedido (o abrir con uno), las líneas y el proveedor se rellenan con lo pendiente.
  useEffect(() => {
    if (!open || receiptId) return
    const currentOrderId = form.getValues('purchaseOrderId')
    if (!currentOrderId) {
      lastPrefilledPurchaseOrderId.current = null
      return
    }
    if (lastPrefilledPurchaseOrderId.current === currentOrderId) return
    const selectedOrder = (purchaseOrdersQuery.data ?? []).find((item) => item.id === currentOrderId)
    if (!selectedOrder) return

    const mapped = receiptLinesFromOrder(selectedOrder)
    const nextSupplierId = form.getValues('supplierId') || selectedOrder.supplierId || ''
    const nextLines = mapped.length > 0 ? mapped : form.getValues('lines')
    if (orderPickedByUser.current) {
      form.setValue('supplierId', nextSupplierId, { shouldDirty: true })
      form.setValue('lines', nextLines, { shouldDirty: true })
    } else {
      // Pedido ya elegido al abrir: el relleno es el punto de partida, no un cambio del usuario.
      form.reset({ ...form.getValues(), supplierId: nextSupplierId, lines: nextLines })
    }
    lastPrefilledPurchaseOrderId.current = currentOrderId
  }, [form, open, receiptId, purchaseOrderId, purchaseOrdersQuery.data])

  const mutation = useMutation({
    mutationFn: (values: GoodsReceiptFormValues) => {
      if (receipt && sourceReceipt) {
        const payload = goodsReceiptUpdatePayload(values, sourceReceipt, linesChanged)
        if (Object.keys(payload).length === 0) return Promise.resolve(sourceReceipt)
        return updateGoodsReceiptRequest(receipt.id, payload)
      }
      return createGoodsReceiptRequest(goodsReceiptCreatePayload(values))
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.goodsReceipts }),
        queryClient.invalidateQueries({ queryKey: queryKeys.inventory }),
        queryClient.invalidateQueries({ queryKey: queryKeys.inventoryLowStock }),
        queryClient.invalidateQueries({ queryKey: queryKeys.purchaseOrders }),
      ])
      onOpenChange(false)
    },
  })

  const submit = formSubmitHandler(form, async (values) => {
    setServerMessage(undefined)
    try {
      await mutation.mutateAsync(values)
    } catch (error) {
      setServerMessage(applyServerErrors(form, error, mapGoodsReceiptServerPath))
      void focusFirstError(document.getElementById(FORM_ID))
    }
  })

  const linesError = errors.lines?.root?.message ?? errors.lines?.message

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title={receipt ? 'Editar recepción' : 'Nueva recepción'}
      description="Entrada de stock real por recepción de proveedor."
      formId={FORM_ID}
      submitLabel={receipt ? 'Guardar cambios' : 'Registrar recepción'}
      isSubmitting={mutation.isPending || receiptDetailQuery.isFetching}
      submitDisabled={receiptDetailQuery.isLoading || !canWrite}
      errorMessage={serverMessage}
      isDirty={isDirty}
      maxWidthClassName="sm:max-w-6xl"
    >
      <Form {...form}>
        <form id={FORM_ID} noValidate className="space-y-4" onSubmit={submit}>
          <div className="grid gap-3 md:grid-cols-4">
            <FormField
              name="supplierId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Proveedor</FormLabel>
                  <FormControl>
                    <Select {...field}>
                      <option value="">Seleccionar</option>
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
            <FormField
              name="purchaseOrderId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Pedido compra</FormLabel>
                  <FormControl>
                    <Select
                      {...field}
                      onChange={(event) => {
                        orderPickedByUser.current = true
                        field.onChange(event)
                      }}
                    >
                      <option value="">Sin pedido</option>
                      {(purchaseOrdersQuery.data ?? [])
                        .filter((item) => !supplierId || item.supplierId === supplierId)
                        .map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.internalNumber}
                          </option>
                        ))}
                    </Select>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <TextFormField name="supplierDeliveryNoteNumber" label="Nº albarán proveedor" max={L.documentNumber} />
            <FormField
              name="receivedAt"
              render={({ field }) => (
                <FormItem>
                  <FormLabel required>Fecha recepción</FormLabel>
                  <FormControl>
                    <Input {...field} type="date" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          <div className="space-y-2">
            <Controller
              control={form.control}
              name="lines"
              render={({ field }) => (
                <GoodsReceiptLinesEditor
                  lines={field.value}
                  onChange={field.onChange}
                  errors={field.value.map((_, index) => readLineErrors(errors.lines?.[index], GOODS_RECEIPT_LINE_FIELDS))}
                  onFieldBlur={(index, name) => void form.trigger(`lines.${index}.${name}`)}
                />
              )}
            />
            {linesError ? (
              <p data-invalid role="alert" className="text-xs text-destructive">
                {linesError}
              </p>
            ) : null}
          </div>
        </form>
      </Form>
    </FormModal>
  )
}
