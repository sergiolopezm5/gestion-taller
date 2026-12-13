import { useEffect, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { FormModal } from '@/shared/ui/form-modal'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import {
  Form,
  FormCharCount,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  TextFormField,
} from '@/components/ui/form'
import { NumberFormField } from '@/shared/ui/number-form-field'
import { CollapsibleSection } from '@/shared/ui/collapsible-section'
import {
  getInventoryRequest,
  getSuggestedSalePriceRequest,
  getSupplierProductsRequest,
} from '@/features/inventory/api/inventory-api'
import { getSuppliersRequest } from '@/features/suppliers/api/suppliers-api'
import { WorkOrderMaterialPicker } from '@/features/workOrders/components/work-order-material-picker'
import {
  createWorkOrderPartRequest,
  updateWorkOrderPartRequest,
} from '@/features/workOrderParts/api/work-order-parts-api'
import { WORK_ORDER_PART_LIMITS as L } from '@/features/workOrderParts/model/limits'
import {
  mapPartServerPath,
  partFormDefaults,
  partFormSchema,
  type PartFormValues,
} from '@/features/workOrderParts/model/part-form-schema'
import type { WorkOrderPart } from '@/features/workOrderParts/model/types'
import { parseTagsInput } from '@/features/workOrders/lib/parse-tags-input'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { focusFirstError } from '@/shared/forms/focus-first-error'
import { formSubmitHandler } from '@/shared/forms/submit'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { formatCurrency } from '@/shared/lib/format'

const FORM_ID = 'part-editor-form'

export function PartEditorDialog({
  open,
  onOpenChange,
  workOrderId,
  part,
  presetServiceId,
  presetLaborId,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  workOrderId: string
  part: WorkOrderPart | null
  presetServiceId?: string | null
  presetLaborId?: string | null
}) {
  const isEditing = Boolean(part)

  const form = useForm<PartFormValues>({
    resolver: zodResolver(partFormSchema),
    defaultValues: partFormDefaults(part, presetServiceId, presetLaborId),
    mode: 'onTouched',
    shouldFocusError: false,
  })
  const [errorMessage, setErrorMessage] = useState<string>()
  const [inventoryItemId, supplierIdSnapshot, nameSnapshot] = useWatch({
    control: form.control,
    name: ['inventoryItemId', 'supplierIdSnapshot', 'nameSnapshot'],
  })

  useEffect(() => {
    // El diálogo toma una copia del material elegido cada vez que se abre.
    form.reset(partFormDefaults(part, presetServiceId, presetLaborId))
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setErrorMessage(undefined)
  }, [form, part, presetServiceId, presetLaborId, open])

  const inventoryQuery = useQuery({
    queryKey: queryKeys.inventory,
    queryFn: getInventoryRequest,
    enabled: open,
  })

  const suppliersQuery = useQuery({
    queryKey: queryKeys.suppliers('true'),
    queryFn: () => getSuppliersRequest('true'),
    enabled: open,
  })

  const selectedInventoryItem = inventoryItemId
    ? (inventoryQuery.data ?? []).find((item) => item.id === inventoryItemId) ?? null
    : null

  const partMaterialId =
    part?.materialId ?? part?.material?.id ?? selectedInventoryItem?.materialId ?? ''

  const supplierProductsQuery = useQuery({
    queryKey: partMaterialId
      ? queryKeys.inventoryItemSupplierLinks(partMaterialId)
      : ['inventory-item-suppliers-disabled'],
    queryFn: () => getSupplierProductsRequest(partMaterialId),
    enabled: open && Boolean(partMaterialId),
  })

  const suggestedSalePriceQuery = useQuery({
    queryKey: partMaterialId
      ? queryKeys.inventorySuggestedSalePrice(partMaterialId, supplierIdSnapshot || undefined)
      : ['inventory-suggested-sale-price-disabled'],
    queryFn: () => getSuggestedSalePriceRequest(partMaterialId, supplierIdSnapshot || undefined),
    enabled: open && Boolean(partMaterialId),
  })

  /** Cambia varios campos a la vez desde un selector (no desde un campo escrito). */
  const setValues = (patch: Partial<PartFormValues>) => {
    for (const [name, value] of Object.entries(patch)) {
      form.setValue(name as keyof PartFormValues, value as never, { shouldDirty: true })
    }
  }

  const handleSelectInventoryItem = (selectedId: string | null) => {
    const id = selectedId ?? ''
    const selected = (inventoryQuery.data ?? []).find((item) => item.id === id)
    const current = form.getValues()
    setValues({
      inventoryItemId: id,
      supplierIdSnapshot: '',
      costSnapshot: '',
      supplierDiscountSnapshotPercent: '',
      nameSnapshot: id ? (selected?.material.name ?? current.nameSnapshot) : current.nameSnapshot,
      referenceSnapshot: id ? (selected?.material.sku ?? current.referenceSnapshot) : current.referenceSnapshot,
    })
  }

  const saveMutation = useMutation({
    mutationFn: async (values: PartFormValues) => {
      const payload = {
        serviceId: values.serviceId || null,
        laborId: values.laborId || null,
        nameSnapshot: values.nameSnapshot || undefined,
        referenceSnapshot: values.referenceSnapshot || null,
        quantity: values.quantity,
        unitPriceSnapshot: values.unitPriceSnapshot || null,
        supplierIdSnapshot: values.supplierIdSnapshot || null,
        costSnapshot: values.costSnapshot || null,
        supplierDiscountSnapshotPercent: values.supplierDiscountSnapshotPercent || null,
        saleUnitPriceSnapshot: values.unitPriceSnapshot || null,
        saleDiscountPercent: values.saleDiscountPercent || null,
        tags: parseTagsInput(values.tagsText),
      }

      if (part) {
        return updateWorkOrderPartRequest(workOrderId, part.id, {
          ...payload,
          inventoryItemId: values.inventoryItemId || null,
        })
      }

      return createWorkOrderPartRequest(workOrderId, {
        ...payload,
        inventoryItemId: values.inventoryItemId || null,
        nameSnapshot: values.inventoryItemId ? undefined : values.nameSnapshot,
        referenceSnapshot: values.inventoryItemId ? undefined : values.referenceSnapshot || null,
      })
    },
    onMutate: async (values) => {
      if (!part) return undefined
      const key = queryKeys.workOrderParts(workOrderId)
      const previous = queryClient.getQueryData<WorkOrderPart[]>(key)
      queryClient.setQueryData<WorkOrderPart[]>(key, (current = []) =>
        current.map((item) =>
          item.id === part.id
            ? {
                ...item,
                serviceId: values.serviceId || null,
                laborId: values.laborId || null,
                nameSnapshot: values.nameSnapshot || item.nameSnapshot,
                referenceSnapshot: values.referenceSnapshot || null,
                quantity: values.quantity,
                unitPriceSnapshot: values.unitPriceSnapshot || null,
                supplierIdSnapshot: values.supplierIdSnapshot || null,
                costSnapshot: values.costSnapshot || null,
                supplierDiscountSnapshotPercent: values.supplierDiscountSnapshotPercent || null,
                saleUnitPriceSnapshot: values.unitPriceSnapshot || null,
                saleDiscountPercent: values.saleDiscountPercent || null,
                tags: parseTagsInput(values.tagsText),
              }
            : item,
        ),
      )
      return { key, previous }
    },
    onError: (error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(context.key, context.previous)
      setErrorMessage(applyServerErrors(form, error, mapPartServerPath))
      void focusFirstError(document.getElementById(FORM_ID))
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.workOrderServices(workOrderId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.workOrderParts(workOrderId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.workOrderDetail(workOrderId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.inventory }),
      ])
      onOpenChange(false)
    },
  })

  const submit = formSubmitHandler(form, async (values) => {
      setErrorMessage(undefined)
      await saveMutation.mutateAsync(values).catch(() => undefined)
  })

  const suggestedNetUnitPrice = suggestedSalePriceQuery.data?.suggestedNetUnitPrice ?? null

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title={part ? `Material · ${part.nameSnapshot}` : 'Nuevo material'}
      formId={FORM_ID}
      submitLabel={isEditing ? 'Guardar' : 'Crear material'}
      isSubmitting={saveMutation.isPending}
      errorMessage={errorMessage}
      isDirty={form.formState.isDirty}
    >
      <Form {...form}>
        <form
          id={FORM_ID}
          noValidate
          className="space-y-4"
          onSubmit={submit}
        >
          <div className="space-y-1.5">
            <Label>Material</Label>
            <WorkOrderMaterialPicker
              items={inventoryQuery.data ?? []}
              value={inventoryItemId}
              onSelect={handleSelectInventoryItem}
              temporaryName={inventoryItemId ? undefined : nameSnapshot}
              onTemporaryName={(name) =>
                setValues({
                  inventoryItemId: '',
                  nameSnapshot: name,
                  // Venía de un material del inventario: su referencia ya no aplica.
                  ...(inventoryItemId ? { referenceSnapshot: '' } : {}),
                })
              }
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <FormField
              name="nameSnapshot"
              render={({ field }) => (
                <FormItem>
                  <FormLabel required={!inventoryItemId}>Nombre</FormLabel>
                  <FormControl>
                    <Input {...field} readOnly={Boolean(inventoryItemId)} maxLength={L.name} />
                  </FormControl>
                  <div className="flex items-start gap-2 empty:hidden">
                    <FormMessage className="min-w-0 flex-1" />
                    <FormCharCount max={L.name} className="ml-auto" />
                  </div>
                </FormItem>
              )}
            />
            <FormField
              name="referenceSnapshot"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Referencia</FormLabel>
                  <FormControl>
                    <Input {...field} readOnly={Boolean(inventoryItemId)} maxLength={L.reference} />
                  </FormControl>
                  <div className="flex items-start gap-2 empty:hidden">
                    <FormMessage className="min-w-0 flex-1" />
                    <FormCharCount max={L.reference} className="ml-auto" />
                  </div>
                </FormItem>
              )}
            />
          </div>

          <div className="space-y-2">
            <div className="grid grid-cols-3 gap-3">
              <NumberFormField name="quantity" label="Cantidad" required />
              <NumberFormField name="unitPriceSnapshot" label="Precio venta" />
              <NumberFormField name="saleDiscountPercent" label="Descuento %" max={100} step="0.01" />
            </div>
            {suggestedNetUnitPrice != null ? (
              <button
                type="button"
                className="text-xs font-medium text-primary hover:underline"
                onClick={() => setValues({ unitPriceSnapshot: String(suggestedNetUnitPrice) })}
              >
                Usar sugerido neto: {formatCurrency(suggestedNetUnitPrice)}
              </button>
            ) : null}
          </div>

          {part ? (
            <p className="text-xs text-muted-foreground">
              Stock: {part.stockEffect} · Subtotal actual: {formatCurrency(part.subtotalSnapshot)} ·
              Proveedor:{' '}
              {part.supplierSnapshot?.name ??
                suppliersQuery.data?.find((supplier) => supplier.id === part.supplierIdSnapshot)?.name ??
                '-'}
            </p>
          ) : null}

          <CollapsibleSection title="Más opciones" description="Compra (proveedor y coste) y tags">
            <div className="space-y-4">
              <FormField
                name="supplierIdSnapshot"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Proveedor</FormLabel>
                    <FormControl>
                      <Select
                        {...field}
                        onChange={(event) => {
                          const nextSupplierId = event.target.value
                          const selectedSupplier = (supplierProductsQuery.data ?? []).find(
                            (item) => item.supplierId === nextSupplierId,
                          )
                          const current = form.getValues()
                          setValues({
                            supplierIdSnapshot: nextSupplierId,
                            costSnapshot: nextSupplierId
                              ? selectedSupplier?.lastCost != null
                                ? String(selectedSupplier.lastCost)
                                : current.costSnapshot
                              : '',
                            supplierDiscountSnapshotPercent: nextSupplierId
                              ? selectedSupplier?.lastDiscountPercent != null
                                ? String(selectedSupplier.lastDiscountPercent)
                                : current.supplierDiscountSnapshotPercent
                              : '',
                          })
                        }}
                      >
                        <option value="">Sin proveedor</option>
                        {(supplierProductsQuery.data ?? []).map((item) => (
                          <option key={item.id} value={item.supplierId}>
                            {item.supplier?.name ?? item.supplierId}
                          </option>
                        ))}
                      </Select>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <div className="grid grid-cols-2 gap-3">
                <NumberFormField name="costSnapshot" label="Coste" />
                <NumberFormField
                  name="supplierDiscountSnapshotPercent"
                  label="Dto. proveedor %"
                  max={100}
                  step="0.01"
                />
              </div>
              <TextFormField name="tagsText" label="Tags (separadas por coma)" />
            </div>
          </CollapsibleSection>
        </form>
      </Form>
    </FormModal>
  )
}
