import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { createSupplierInvoiceRequest } from '@/features/supplierInvoices/api/supplier-invoices-api'
import { createEmptySupplierInvoiceForm } from '@/features/inventory/lib/ui'
import { getSuppliersRequest } from '@/features/suppliers/api/suppliers-api'
import { queryKeys } from '@/shared/api/query-keys'
import { FormModal } from '@/shared/ui/form-modal'

export function SupplierInvoiceEditorDialog({
  open,
  canWrite,
  onOpenChange,
}: {
  open: boolean
  canWrite: boolean
  onOpenChange: (open: boolean) => void
}) {
  const queryClient = useQueryClient()
  const [form, setForm] = useState(createEmptySupplierInvoiceForm())

  useEffect(() => {
    if (open) setForm(createEmptySupplierInvoiceForm())
  }, [open])

  const suppliersQuery = useQuery({
    queryKey: queryKeys.suppliers('true'),
    queryFn: () => getSuppliersRequest('true'),
    enabled: open,
  })

  const mutation = useMutation({
    mutationFn: () =>
      createSupplierInvoiceRequest({
        supplierId: form.supplierId,
        invoiceNumber: form.invoiceNumber,
        invoiceDate: form.invoiceDate,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.supplierInvoices })
      onOpenChange(false)
    },
  })

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title="Nueva factura de proveedor"
      formId="supplier-invoice-form"
      submitLabel="Crear factura"
      isSubmitting={mutation.isPending}
      submitDisabled={!canWrite || !form.supplierId || !form.invoiceNumber.trim()}
      errorMessage={mutation.error?.message}
    >
      <form
        id="supplier-invoice-form"
        className="grid gap-3 md:grid-cols-3"
        onSubmit={(event) => {
          event.preventDefault()
          mutation.mutate()
        }}
      >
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
        <Field label="Numero factura">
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
      </form>
    </FormModal>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <label className="text-sm font-medium">{label}</label>
      {children}
    </div>
  )
}
