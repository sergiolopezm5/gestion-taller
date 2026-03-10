import type { ReactNode } from 'react'
import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { getGoodsReceiptsRequest } from '@/features/goodsReceipts/api/goods-receipts-api'
import type { GoodsReceipt } from '@/features/goodsReceipts/model/types'
import { valueToInput } from '@/features/inventory/lib/ui'
import {
  createSupplierInvoiceRequest,
  updateSupplierInvoiceRequest,
} from '@/features/supplierInvoices/api/supplier-invoices-api'
import {
  SupplierInvoiceLinesEditor,
  type SupplierInvoiceLineForm,
} from '@/features/supplierInvoices/components/supplier-invoice-lines-editor'
import type { SupplierInvoice } from '@/features/supplierInvoices/model/types'
import { getSuppliersRequest } from '@/features/suppliers/api/suppliers-api'
import { queryKeys } from '@/shared/api/query-keys'
import { formatDateOnly } from '@/shared/lib/format'
import { FormModal } from '@/shared/ui/form-modal'
import { useAppAlert } from '@/shared/ui/use-app-alert'

type FormState = {
  supplierId: string
  goodsReceiptIds: string[]
  invoiceNumber: string
  invoiceDate: string
  notes: string
  applyStock: boolean
  totalNet: string
  totalTax: string
  totalGross: string
  lines: SupplierInvoiceLineForm[]
}

function createEmptyForm(): FormState {
  return {
    supplierId: '',
    goodsReceiptIds: [],
    invoiceNumber: '',
    invoiceDate: new Date().toISOString().slice(0, 10),
    notes: '',
    applyStock: false,
    totalNet: '',
    totalTax: '',
    totalGross: '',
    lines: [],
  }
}

function buildInvoiceLinesFromReceipts(receipts: GoodsReceipt[], selectedIds: string[]): SupplierInvoiceLineForm[] {
  const selectedSet = new Set(selectedIds)
  const lines: SupplierInvoiceLineForm[] = []
  for (const receipt of receipts) {
    if (!selectedSet.has(receipt.id)) continue
    for (const line of receipt.lines) {
      lines.push({
        materialId: line.materialId ?? '',
        goodsReceiptLineId: line.id,
        goodsReceiptInternalNumber: receipt.internalNumber,
        oemReferenceSnapshot: line.oemReferenceSnapshot ?? '',
        quantity: valueToInput(line.quantity),
        unitCost: valueToInput(line.unitCost),
        supplierDiscountPercent: valueToInput(line.supplierDiscountPercent),
        supplierTaxPercent: valueToInput(line.supplierTaxPercent),
        supplierReferenceSnapshot: line.supplierReferenceSnapshot ?? '',
        nameSnapshot: line.nameSnapshot ?? '',
      })
    }
  }
  return lines
}

function toFormState(invoice: SupplierInvoice): FormState {
  const goodsReceiptIds = (invoice.receipts ?? []).map((receipt) => receipt.goodsReceiptId)
  const originByGoodsReceiptLineId = new Map<string, string>()
  for (const receiptLink of invoice.receipts ?? []) {
    const internalNumber = receiptLink.goodsReceipt?.internalNumber ?? ''
    for (const receiptLine of receiptLink.goodsReceipt?.lines ?? []) {
      originByGoodsReceiptLineId.set(receiptLine.id, internalNumber)
    }
  }

  return {
    supplierId: invoice.supplierId,
    goodsReceiptIds,
    invoiceNumber: invoice.invoiceNumber ?? '',
    invoiceDate: invoice.invoiceDate.slice(0, 10),
    notes: invoice.notes ?? '',
    applyStock: Boolean(invoice.receivedWithoutDeliveryNote),
    totalNet: valueToInput(invoice.totalNet),
    totalTax: valueToInput(invoice.totalTax),
    totalGross: valueToInput(invoice.totalGross),
    lines: (invoice.lines ?? []).map((line) => ({
      materialId: line.materialId ?? '',
      goodsReceiptLineId: line.goodsReceiptLineId ?? '',
      goodsReceiptInternalNumber: line.goodsReceiptLineId
        ? originByGoodsReceiptLineId.get(line.goodsReceiptLineId) ?? ''
        : '',
      oemReferenceSnapshot: line.oemReferenceSnapshot ?? '',
      quantity: valueToInput(line.quantity),
      unitCost: valueToInput(line.unitCost),
      supplierDiscountPercent: valueToInput(line.supplierDiscountPercent),
      supplierTaxPercent: valueToInput(line.supplierTaxPercent),
      supplierReferenceSnapshot: line.supplierReferenceSnapshot ?? '',
      nameSnapshot: line.nameSnapshot,
    })),
  }
}

function toNumber(value: string) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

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
  const [form, setForm] = useState<FormState>(createEmptyForm())
  const [linesTouched, setLinesTouched] = useState(false)

  useEffect(() => {
    if (!open) return
    setLinesTouched(false)
    if (invoice) {
      setForm(toFormState(invoice))
      return
    }
    setForm(createEmptyForm())
  }, [open, invoice])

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

  const availableReceipts = useMemo(
    () =>
      (goodsReceiptsQuery.data ?? []).filter(
        (receipt) => !!form.supplierId && receipt.supplierId === form.supplierId,
      ),
    [form.supplierId, goodsReceiptsQuery.data],
  )

  const computedTotals = useMemo(() => {
    let net = 0
    let tax = 0
    let gross = 0

    for (const line of form.lines) {
      const quantity = toNumber(line.quantity)
      const unitCost = toNumber(line.unitCost)
      const discountPercent = toNumber(line.supplierDiscountPercent)
      const taxPercent = toNumber(line.supplierTaxPercent)
      const unitNet = unitCost * (1 - discountPercent / 100)
      const lineNet = quantity * unitNet
      const lineTax = lineNet * (taxPercent / 100)
      net += lineNet
      tax += lineTax
      gross += lineNet + lineTax
    }

    return {
      totalNet: net.toFixed(2),
      totalTax: tax.toFixed(2),
      totalGross: gross.toFixed(2),
    }
  }, [form.lines])

  const hasLines = form.lines.length > 0
  const canApplyStock =
    hasLines &&
    form.goodsReceiptIds.length === 0 &&
    form.lines.every((line) => !line.goodsReceiptLineId)

  useEffect(() => {
    if (canApplyStock) return
    setForm((prev) => (prev.applyStock ? { ...prev, applyStock: false } : prev))
  }, [canApplyStock])

  const mutation = useMutation({
    mutationFn: () => {
      const mappedLines = form.lines.map((line) => ({
        goodsReceiptLineId: line.goodsReceiptLineId || undefined,
        materialId: line.materialId || undefined,
        quantity: line.quantity,
        unitCost: line.unitCost,
        supplierDiscountPercent: line.supplierDiscountPercent || undefined,
        supplierTaxPercent: line.supplierTaxPercent || undefined,
        supplierReferenceSnapshot: line.supplierReferenceSnapshot || undefined,
        oemReferenceSnapshot: line.oemReferenceSnapshot || undefined,
        nameSnapshot: line.nameSnapshot,
      }))
      const payload = {
        supplierId: form.supplierId,
        goodsReceiptIds: invoice
          ? form.goodsReceiptIds
          : form.goodsReceiptIds.length > 0
            ? form.goodsReceiptIds
            : undefined,
        invoiceNumber: form.invoiceNumber || undefined,
        invoiceDate: form.invoiceDate,
        notes: form.notes || undefined,
        applyStock: canApplyStock && hasLines ? form.applyStock : undefined,
        totalNet: hasLines ? computedTotals.totalNet : form.totalNet || undefined,
        totalTax: hasLines ? computedTotals.totalTax : form.totalTax || undefined,
        totalGross: hasLines ? computedTotals.totalGross : form.totalGross || undefined,
      }

      if (invoice) {
        return updateSupplierInvoiceRequest(invoice.id, {
          ...payload,
          lines: linesTouched ? (hasLines ? mappedLines : []) : undefined,
        })
      }
      return createSupplierInvoiceRequest({
        ...payload,
        lines: hasLines ? mappedLines : undefined,
      })
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.supplierInvoices })
      await queryClient.invalidateQueries({ queryKey: queryKeys.goodsReceipts })
      onOpenChange(false)
    },
  })

  const linesInvalid = form.lines.some(
    (line) => !line.quantity.trim() || !line.unitCost.trim() || !line.nameSnapshot.trim(),
  )

  const applyReceiptSelection = (nextSelectedIds: string[]) => {
    const importedLines = buildInvoiceLinesFromReceipts(
      goodsReceiptsQuery.data ?? [],
      nextSelectedIds,
    )
    setLinesTouched(true)
    setForm((prev) => ({
      ...prev,
      goodsReceiptIds: nextSelectedIds,
      lines: importedLines,
      applyStock: false,
    }))
  }

  const onReceiptToggle = async (receiptId: string, checked: boolean) => {
    const nextSelectedIds = checked
      ? Array.from(new Set([...form.goodsReceiptIds, receiptId]))
      : form.goodsReceiptIds.filter((id) => id !== receiptId)

    if (hasLines) {
      const approved = await confirm({
        tone: 'warning',
        title: 'Reemplazar líneas de factura',
        description:
          'Cambiar los albaranes seleccionados reemplazará todas las líneas actuales de la factura.',
        confirmAction: { label: 'Reemplazar líneas' },
      })
      if (!approved) return
    }

    applyReceiptSelection(nextSelectedIds)
  }

  const onSupplierChange = async (nextSupplierId: string) => {
    if (form.supplierId === nextSupplierId) {
      setForm((prev) => ({ ...prev, supplierId: nextSupplierId }))
      return
    }

    if (hasLines || form.goodsReceiptIds.length > 0) {
      const approved = await confirm({
        tone: 'warning',
        title: 'Cambiar proveedor',
        description:
          'Cambiar proveedor limpiará albaranes seleccionados y líneas de factura para evitar inconsistencias.',
        confirmAction: { label: 'Cambiar proveedor' },
      })
      if (!approved) return
      setLinesTouched(true)
      setForm((prev) => ({
        ...prev,
        supplierId: nextSupplierId,
        goodsReceiptIds: [],
        lines: [],
        applyStock: false,
      }))
      return
    }

    setForm((prev) => ({
      ...prev,
      supplierId: nextSupplierId,
      goodsReceiptIds: [],
    }))
  }

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title={invoice ? 'Editar factura de proveedor' : 'Nueva factura de proveedor'}
      description="Selecciona albaranes para copiar líneas automáticamente. Luego ajusta lo necesario según la factura física."
      formId="supplier-invoice-form"
      submitLabel={invoice ? 'Guardar cambios' : 'Crear factura'}
      isSubmitting={mutation.isPending}
      submitDisabled={!canWrite || !form.supplierId || !form.invoiceDate || linesInvalid}
      errorMessage={mutation.error?.message}
      maxWidthClassName="sm:max-w-6xl"
    >
      <form
        id="supplier-invoice-form"
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          mutation.mutate()
        }}
      >
        <div className="grid gap-3 md:grid-cols-3">
          <Field label="Proveedor">
            <Select
              value={form.supplierId}
              onChange={(event) => void onSupplierChange(event.target.value)}
            >
              <option value="">Seleccionar</option>
              {(suppliersQuery.data ?? []).map((supplier) => (
                <option key={supplier.id} value={supplier.id}>
                  {supplier.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Nº factura proveedor">
            <Input
              value={form.invoiceNumber}
              onChange={(event) => setForm((prev) => ({ ...prev, invoiceNumber: event.target.value }))}
            />
          </Field>
          <Field label="Fecha factura">
            <Input
              type="date"
              value={form.invoiceDate}
              onChange={(event) => setForm((prev) => ({ ...prev, invoiceDate: event.target.value }))}
            />
          </Field>
        </div>

        <Field label="Albaranes del proveedor" className="space-y-2">
          {form.supplierId ? (
            availableReceipts.length > 0 ? (
              <div className="grid gap-2 rounded-lg border p-3 md:grid-cols-2">
                {availableReceipts.map((receipt) => {
                  const checked = form.goodsReceiptIds.includes(receipt.id)
                  return (
                    <label key={receipt.id} className="flex items-start gap-2 rounded-md border p-2 text-sm">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(event) => void onReceiptToggle(receipt.id, event.target.checked)}
                      />
                      <span>
                        <strong>{receipt.internalNumber}</strong>
                        <span className="block text-xs text-muted-foreground">
                          {formatDateOnly(receipt.receivedAt)} · {receipt.lines.length} líneas
                        </span>
                      </span>
                    </label>
                  )
                })}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No hay albaranes disponibles para este proveedor.</p>
            )
          ) : (
            <p className="text-sm text-muted-foreground">Selecciona proveedor para cargar albaranes.</p>
          )}
        </Field>

        <Field label="Notas">
          <textarea
            rows={3}
            value={form.notes}
            onChange={(event) => setForm((prev) => ({ ...prev, notes: event.target.value }))}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          />
        </Field>

        <SupplierInvoiceLinesEditor
          lines={form.lines}
          onChange={(lines) => {
            setLinesTouched(true)
            setForm((prev) => ({ ...prev, lines }))
          }}
        />

        <div className="grid gap-3 rounded-xl border bg-muted/10 p-3 md:grid-cols-4">
          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <input
              type="checkbox"
              checked={form.applyStock}
              disabled={!canApplyStock}
              onChange={(event) => setForm((prev) => ({ ...prev, applyStock: event.target.checked }))}
            />
            Aplicar stock sin albarán
          </label>
          <Field label="Total neto">
            <Input
              value={hasLines ? computedTotals.totalNet : form.totalNet}
              disabled={hasLines}
              onChange={(event) => setForm((prev) => ({ ...prev, totalNet: event.target.value }))}
            />
          </Field>
          <Field label="Total impuesto">
            <Input
              value={hasLines ? computedTotals.totalTax : form.totalTax}
              disabled={hasLines}
              onChange={(event) => setForm((prev) => ({ ...prev, totalTax: event.target.value }))}
            />
          </Field>
          <Field label="Total bruto">
            <Input
              value={hasLines ? computedTotals.totalGross : form.totalGross}
              disabled={hasLines}
              onChange={(event) => setForm((prev) => ({ ...prev, totalGross: event.target.value }))}
            />
          </Field>
        </div>
      </form>
    </FormModal>
  )
}

function Field({
  label,
  className,
  children,
}: {
  label: string
  className?: string
  children: ReactNode
}) {
  return (
    <div className={className ? `space-y-1 ${className}` : 'space-y-1'}>
      <label className="text-sm font-medium">{label}</label>
      {children}
    </div>
  )
}
