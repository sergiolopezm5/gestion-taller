import { useEffect, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { FormModal } from '@/shared/ui/form-modal'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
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
import type { WorkOrderPart } from '@/features/workOrderParts/model/types'
import { parseTagsInput } from '@/features/workOrders/lib/parse-tags-input'
import { getErrorMessage } from '@/shared/api/http-client'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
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

  const [form, setForm] = useState({
    serviceId: '',
    laborId: '',
    inventoryItemId: '',
    supplierIdSnapshot: '',
    nameSnapshot: '',
    referenceSnapshot: '',
    quantity: '1',
    unitPriceSnapshot: '',
    costSnapshot: '',
    supplierDiscountSnapshotPercent: '',
    saleDiscountPercent: '',
    tagsText: '',
  })
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    // The modal intentionally snapshots the selected part whenever it opens.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setForm({
      serviceId: part?.serviceId ?? presetServiceId ?? '',
      laborId: part?.laborId ?? presetLaborId ?? '',
      inventoryItemId: part?.inventoryItemId ?? '',
      supplierIdSnapshot: part?.supplierIdSnapshot ?? '',
      nameSnapshot: part?.nameSnapshot ?? '',
      referenceSnapshot: part?.referenceSnapshot ?? '',
      quantity: part ? String(part.quantity) : '1',
      unitPriceSnapshot:
        part?.saleUnitPriceSnapshot != null
          ? String(part.saleUnitPriceSnapshot)
          : part?.unitPriceSnapshot != null
            ? String(part.unitPriceSnapshot)
            : '',
      costSnapshot: part?.costSnapshot != null ? String(part.costSnapshot) : '',
      supplierDiscountSnapshotPercent:
        part?.supplierDiscountSnapshotPercent != null
          ? String(part.supplierDiscountSnapshotPercent)
          : '',
      saleDiscountPercent:
        part?.saleDiscountPercent != null ? String(part.saleDiscountPercent) : '',
      tagsText: (part?.tags ?? []).join(', '),
    })
    setErrorMessage('')
  }, [part, presetServiceId, presetLaborId, open])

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

  const selectedInventoryItem = form.inventoryItemId
    ? (inventoryQuery.data ?? []).find((item) => item.id === form.inventoryItemId) ?? null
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
      ? queryKeys.inventorySuggestedSalePrice(partMaterialId, form.supplierIdSnapshot || undefined)
      : ['inventory-suggested-sale-price-disabled'],
    queryFn: () => getSuggestedSalePriceRequest(partMaterialId, form.supplierIdSnapshot || undefined),
    enabled: open && Boolean(partMaterialId),
  })

  const handleSelectInventoryItem = (inventoryItemId: string | null) => {
    const id = inventoryItemId ?? ''
    const selected = (inventoryQuery.data ?? []).find((item) => item.id === id)
    setForm((prev) => ({
      ...prev,
      inventoryItemId: id,
      supplierIdSnapshot: '',
      costSnapshot: '',
      supplierDiscountSnapshotPercent: '',
      nameSnapshot: id ? (selected?.material.name ?? prev.nameSnapshot) : prev.nameSnapshot,
      referenceSnapshot: id
        ? (selected?.material.sku ?? prev.referenceSnapshot)
        : prev.referenceSnapshot,
    }))
  }

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        serviceId: form.serviceId || null,
        laborId: form.laborId || null,
        nameSnapshot: form.nameSnapshot || undefined,
        referenceSnapshot: form.referenceSnapshot || null,
        quantity: form.quantity,
        unitPriceSnapshot: form.unitPriceSnapshot || null,
        supplierIdSnapshot: form.supplierIdSnapshot || null,
        costSnapshot: form.costSnapshot || null,
        supplierDiscountSnapshotPercent: form.supplierDiscountSnapshotPercent || null,
        saleUnitPriceSnapshot: form.unitPriceSnapshot || null,
        saleDiscountPercent: form.saleDiscountPercent || null,
        tags: parseTagsInput(form.tagsText),
      }

      if (part) {
        return updateWorkOrderPartRequest(workOrderId, part.id, {
          ...payload,
          inventoryItemId: form.inventoryItemId || null,
        })
      }

      return createWorkOrderPartRequest(workOrderId, {
        ...payload,
        inventoryItemId: form.inventoryItemId || null,
        nameSnapshot: form.inventoryItemId ? undefined : form.nameSnapshot,
        referenceSnapshot: form.inventoryItemId ? undefined : form.referenceSnapshot || null,
      })
    },
    onMutate: async () => {
      if (!part) return undefined
      const key = queryKeys.workOrderParts(workOrderId)
      const previous = queryClient.getQueryData<WorkOrderPart[]>(key)
      queryClient.setQueryData<WorkOrderPart[]>(key, (current = []) =>
        current.map((item) =>
          item.id === part.id
            ? {
                ...item,
                serviceId: form.serviceId || null,
                laborId: form.laborId || null,
                nameSnapshot: form.nameSnapshot || item.nameSnapshot,
                referenceSnapshot: form.referenceSnapshot || null,
                quantity: form.quantity,
                unitPriceSnapshot: form.unitPriceSnapshot || null,
                supplierIdSnapshot: form.supplierIdSnapshot || null,
                costSnapshot: form.costSnapshot || null,
                supplierDiscountSnapshotPercent: form.supplierDiscountSnapshotPercent || null,
                saleUnitPriceSnapshot: form.unitPriceSnapshot || null,
                saleDiscountPercent: form.saleDiscountPercent || null,
                tags: parseTagsInput(form.tagsText),
              }
            : item,
        ),
      )
      return { key, previous }
    },
    onError: (error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(context.key, context.previous)
      setErrorMessage(getErrorMessage(error))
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
    >
      <form
        id={FORM_ID}
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          setErrorMessage('')
          saveMutation.mutate()
        }}
      >
        <div className="space-y-1.5">
          <Label>Material</Label>
          <WorkOrderMaterialPicker
            items={inventoryQuery.data ?? []}
            value={form.inventoryItemId}
            onSelect={handleSelectInventoryItem}
          />
        </div>

        {!form.inventoryItemId ? (
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="part-name">Nombre *</Label>
              <Input
                id="part-name"
                value={form.nameSnapshot}
                onChange={(event) => setForm((prev) => ({ ...prev, nameSnapshot: event.target.value }))}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="part-reference">Referencia</Label>
              <Input
                id="part-reference"
                value={form.referenceSnapshot}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, referenceSnapshot: event.target.value }))
                }
              />
            </div>
          </div>
        ) : null}

        <div className="space-y-3 rounded-lg border bg-muted/10 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Compra
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="part-supplier">Proveedor</Label>
            <select
              id="part-supplier"
              className="h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm"
              value={form.supplierIdSnapshot}
              onChange={(event) => {
                const supplierIdSnapshot = event.target.value
                const selectedSupplier = (supplierProductsQuery.data ?? []).find(
                  (item) => item.supplierId === supplierIdSnapshot,
                )
                setForm((prev) => ({
                  ...prev,
                  supplierIdSnapshot,
                  costSnapshot: supplierIdSnapshot
                    ? selectedSupplier?.lastCost != null
                      ? String(selectedSupplier.lastCost)
                      : prev.costSnapshot
                    : '',
                  supplierDiscountSnapshotPercent: supplierIdSnapshot
                    ? selectedSupplier?.lastDiscountPercent != null
                      ? String(selectedSupplier.lastDiscountPercent)
                      : prev.supplierDiscountSnapshotPercent
                    : '',
                }))
              }}
            >
              <option value="">Sin proveedor</option>
              {(supplierProductsQuery.data ?? []).map((item) => (
                <option key={item.id} value={item.supplierId}>
                  {item.supplier?.name ?? item.supplierId}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="part-cost">Coste</Label>
              <Input
                id="part-cost"
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                value={form.costSnapshot}
                onChange={(event) => setForm((prev) => ({ ...prev, costSnapshot: event.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="part-supplier-discount">Dto. proveedor %</Label>
              <Input
                id="part-supplier-discount"
                type="number"
                inputMode="decimal"
                min={0}
                max={100}
                step="0.01"
                value={form.supplierDiscountSnapshotPercent}
                onChange={(event) =>
                  setForm((prev) => ({
                    ...prev,
                    supplierDiscountSnapshotPercent: event.target.value,
                  }))
                }
              />
            </div>
          </div>
        </div>

        <div className="space-y-3 rounded-lg border bg-muted/10 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Venta
          </p>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="part-quantity">Cantidad *</Label>
              <Input
                id="part-quantity"
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                value={form.quantity}
                onChange={(event) => setForm((prev) => ({ ...prev, quantity: event.target.value }))}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="part-price">Precio venta</Label>
              <Input
                id="part-price"
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                value={form.unitPriceSnapshot}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, unitPriceSnapshot: event.target.value }))
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="part-discount">Descuento %</Label>
              <Input
                id="part-discount"
                type="number"
                inputMode="decimal"
                min={0}
                max={100}
                step="0.01"
                value={form.saleDiscountPercent}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, saleDiscountPercent: event.target.value }))
                }
              />
            </div>
          </div>
          {suggestedNetUnitPrice != null ? (
            <button
              type="button"
              className="text-xs font-medium text-primary hover:underline"
              onClick={() =>
                setForm((prev) => ({
                  ...prev,
                  unitPriceSnapshot: String(suggestedNetUnitPrice),
                }))
              }
            >
              Usar sugerido neto: {formatCurrency(suggestedNetUnitPrice)}
            </button>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="part-tags">Tags (separadas por coma)</Label>
          <Input
            id="part-tags"
            value={form.tagsText}
            onChange={(event) => setForm((prev) => ({ ...prev, tagsText: event.target.value }))}
          />
        </div>

        {part ? (
          <div className="grid grid-cols-3 gap-3 rounded-lg border bg-muted/20 p-3">
            <div className="flex flex-col gap-0.5">
              <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Subtotal actual
              </span>
              <span className="text-sm font-medium text-foreground">
                {formatCurrency(part.subtotalSnapshot)}
              </span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Stock
              </span>
              <span className="text-sm font-medium text-foreground">{part.stockEffect}</span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Proveedor
              </span>
              <span className="truncate text-sm font-medium text-foreground">
                {part.supplierSnapshot?.name ??
                  suppliersQuery.data?.find((supplier) => supplier.id === part.supplierIdSnapshot)
                    ?.name ??
                  '-'}
              </span>
            </div>
          </div>
        ) : null}
      </form>
    </FormModal>
  )
}
