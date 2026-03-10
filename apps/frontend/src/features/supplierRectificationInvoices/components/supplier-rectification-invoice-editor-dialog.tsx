import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import {
  createSupplierRectificationInvoiceRequest,
  updateSupplierRectificationInvoiceRequest,
} from '@/features/supplierRectificationInvoices/api/supplier-rectification-invoices-api'
import type { SupplierRectificationInvoice } from '@/features/supplierRectificationInvoices/model/types'
import { getSupplierInvoicesRequest } from '@/features/supplierInvoices/api/supplier-invoices-api'
import { getSupplierReturnsRequest } from '@/features/supplierReturns/api/supplier-returns-api'
import { getSuppliersRequest } from '@/features/suppliers/api/suppliers-api'
import { queryKeys } from '@/shared/api/query-keys'
import { FormModal } from '@/shared/ui/form-modal'
import { valueToInput } from '@/features/inventory/lib/ui'

type FormState = {
  supplierId: string
  supplierInvoiceId: string
  supplierReturnId: string
  supplierRectificationNumber: string
  type: 'TOTAL' | 'PARTIAL'
  invoiceDate: string
  notes: string
  lines: Array<{
    quantity: string
    unitCost: string
    nameSnapshot: string
  }>
}

function createEmptyForm(): FormState {
  return {
    supplierId: '',
    supplierInvoiceId: '',
    supplierReturnId: '',
    supplierRectificationNumber: '',
    type: 'PARTIAL',
    invoiceDate: new Date().toISOString().slice(0, 10),
    notes: '',
    lines: [{ quantity: '1', unitCost: '', nameSnapshot: '' }],
  }
}

export function SupplierRectificationInvoiceEditorDialog({
  open,
  canWrite,
  item,
  onOpenChange,
}: {
  open: boolean
  canWrite: boolean
  item?: SupplierRectificationInvoice | null
  onOpenChange: (open: boolean) => void
}) {
  const queryClient = useQueryClient()
  const [form, setForm] = useState<FormState>(createEmptyForm())

  useEffect(() => {
    if (!open) return
    if (!item) {
      setForm(createEmptyForm())
      return
    }
    setForm({
      supplierId: item.supplierId,
      supplierInvoiceId: item.supplierInvoiceId,
      supplierReturnId: item.supplierReturnId ?? '',
      supplierRectificationNumber: item.supplierRectificationNumber ?? '',
      type: item.type,
      invoiceDate: item.invoiceDate.slice(0, 10),
      notes: item.notes ?? '',
      lines:
        item.lines.length > 0
          ? item.lines.map((line) => ({
              quantity: valueToInput(line.quantity),
              unitCost: valueToInput(line.unitCost),
              nameSnapshot: line.nameSnapshot,
            }))
          : createEmptyForm().lines,
    })
  }, [open, item])

  const suppliersQuery = useQuery({
    queryKey: queryKeys.suppliers('true'),
    queryFn: () => getSuppliersRequest('true'),
    enabled: open,
  })
  const invoicesQuery = useQuery({
    queryKey: queryKeys.supplierInvoices,
    queryFn: getSupplierInvoicesRequest,
    enabled: open,
  })
  const returnsQuery = useQuery({
    queryKey: queryKeys.supplierReturns,
    queryFn: getSupplierReturnsRequest,
    enabled: open,
  })

  const mutation = useMutation({
    mutationFn: () => {
      const payload = {
        supplierId: form.supplierId,
        supplierInvoiceId: form.supplierInvoiceId,
        supplierReturnId: form.supplierReturnId || undefined,
        supplierRectificationNumber: form.supplierRectificationNumber || undefined,
        type: form.type,
        invoiceDate: form.invoiceDate,
        notes: form.notes || undefined,
        lines: form.lines.map((line) => ({
          quantity: line.quantity,
          unitCost: line.unitCost || undefined,
          nameSnapshot: line.nameSnapshot,
        })),
      }
      if (item) {
        return updateSupplierRectificationInvoiceRequest(item.id, payload)
      }
      return createSupplierRectificationInvoiceRequest(payload)
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.supplierRectificationInvoices })
      onOpenChange(false)
    },
  })

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title={item ? 'Editar factura rectificativa' : 'Nueva factura rectificativa'}
      description="Rectificación total o parcial sobre factura proveedor."
      formId="supplier-rectification-form"
      submitLabel={item ? 'Guardar cambios' : 'Crear rectificativa'}
      isSubmitting={mutation.isPending}
      submitDisabled={!canWrite || !form.supplierId || !form.supplierInvoiceId}
      errorMessage={mutation.error?.message}
      maxWidthClassName="sm:max-w-5xl"
    >
      <form
        id="supplier-rectification-form"
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          mutation.mutate()
        }}
      >
        <div className="grid gap-3 md:grid-cols-4">
          <Field label="Proveedor">
            <Select
              value={form.supplierId}
              onChange={(event) => setForm((prev) => ({ ...prev, supplierId: event.target.value }))}
            >
              <option value="">Seleccionar</option>
              {(suppliersQuery.data ?? []).map((supplier) => (
                <option key={supplier.id} value={supplier.id}>
                  {supplier.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Factura proveedor">
            <Select
              value={form.supplierInvoiceId}
              onChange={(event) => setForm((prev) => ({ ...prev, supplierInvoiceId: event.target.value }))}
            >
              <option value="">Seleccionar</option>
              {(invoicesQuery.data ?? [])
                .filter((item) => !form.supplierId || item.supplierId === form.supplierId)
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.internalNumber} · {item.invoiceNumber ?? '-'}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label="Devolución (opcional)">
            <Select
              value={form.supplierReturnId}
              onChange={(event) => setForm((prev) => ({ ...prev, supplierReturnId: event.target.value }))}
            >
              <option value="">Sin devolución</option>
              {(returnsQuery.data ?? [])
                .filter((item) => !form.supplierId || item.supplierId === form.supplierId)
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.internalNumber}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label="Tipo">
            <Select
              value={form.type}
              onChange={(event) => setForm((prev) => ({ ...prev, type: event.target.value as FormState['type'] }))}
            >
              <option value="PARTIAL">PARTIAL</option>
              <option value="TOTAL">TOTAL</option>
            </Select>
          </Field>
          <Field label="Nº rectificativa proveedor">
            <Input
              value={form.supplierRectificationNumber}
              onChange={(event) => setForm((prev) => ({ ...prev, supplierRectificationNumber: event.target.value }))}
            />
          </Field>
          <Field label="Fecha">
            <Input
              type="date"
              value={form.invoiceDate}
              onChange={(event) => setForm((prev) => ({ ...prev, invoiceDate: event.target.value }))}
            />
          </Field>
          <Field label="Notas" className="md:col-span-4">
            <textarea
              rows={3}
              value={form.notes}
              onChange={(event) => setForm((prev) => ({ ...prev, notes: event.target.value }))}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            />
          </Field>
        </div>

        <div className="space-y-2">
          {form.lines.map((line, index) => (
            <div key={index} className="grid gap-2 rounded-lg border p-3 md:grid-cols-12">
              <Input
                className="md:col-span-6"
                placeholder="Descripción"
                value={line.nameSnapshot}
                onChange={(event) =>
                  setForm((prev) => ({
                    ...prev,
                    lines: prev.lines.map((current, currentIndex) =>
                      currentIndex === index ? { ...current, nameSnapshot: event.target.value } : current,
                    ),
                  }))
                }
              />
              <Input
                className="md:col-span-2"
                placeholder="Qty"
                value={line.quantity}
                onChange={(event) =>
                  setForm((prev) => ({
                    ...prev,
                    lines: prev.lines.map((current, currentIndex) =>
                      currentIndex === index ? { ...current, quantity: event.target.value } : current,
                    ),
                  }))
                }
              />
              <Input
                className="md:col-span-2"
                placeholder="Coste"
                value={line.unitCost}
                onChange={(event) =>
                  setForm((prev) => ({
                    ...prev,
                    lines: prev.lines.map((current, currentIndex) =>
                      currentIndex === index ? { ...current, unitCost: event.target.value } : current,
                    ),
                  }))
                }
              />
              <Button
                className="md:col-span-2"
                type="button"
                variant="outline"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    lines:
                      prev.lines.length === 1
                        ? prev.lines
                        : prev.lines.filter((_, currentIndex) => currentIndex !== index),
                  }))
                }
              >
                Eliminar
              </Button>
            </div>
          ))}
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={() =>
            setForm((prev) => ({
              ...prev,
              lines: [...prev.lines, { quantity: '1', unitCost: '', nameSnapshot: '' }],
            }))
          }
        >
          Añadir línea
        </Button>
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
