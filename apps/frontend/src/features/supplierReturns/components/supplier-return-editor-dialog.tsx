import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { getMaterialsRequest } from '@/features/materials/api/materials-api'
import {
  createSupplierReturnRequest,
  updateSupplierReturnRequest,
} from '@/features/supplierReturns/api/supplier-returns-api'
import type { SupplierReturn } from '@/features/supplierReturns/model/types'
import { getSuppliersRequest } from '@/features/suppliers/api/suppliers-api'
import { queryKeys } from '@/shared/api/query-keys'
import { FormModal } from '@/shared/ui/form-modal'
import { valueToInput } from '@/features/inventory/lib/ui'

type FormState = {
  supplierId: string
  workOrderId: string
  vehicleId: string
  supplierReturnNumber: string
  notes: string
  lines: Array<{
    materialId: string
    quantity: string
    unitCost: string
    supplierReferenceSnapshot: string
    nameSnapshot: string
  }>
}

function createEmptyForm(): FormState {
  return {
    supplierId: '',
    workOrderId: '',
    vehicleId: '',
    supplierReturnNumber: '',
    notes: '',
    lines: [
      {
        materialId: '',
        quantity: '1',
        unitCost: '',
        supplierReferenceSnapshot: '',
        nameSnapshot: '',
      },
    ],
  }
}

export function SupplierReturnEditorDialog({
  open,
  canWrite,
  item,
  onOpenChange,
}: {
  open: boolean
  canWrite: boolean
  item?: SupplierReturn | null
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
      workOrderId: item.workOrderId ?? '',
      vehicleId: item.vehicleId ?? '',
      supplierReturnNumber: item.supplierReturnNumber ?? '',
      notes: item.notes ?? '',
      lines:
        item.lines.length > 0
          ? item.lines.map((line) => ({
              materialId: line.materialId ?? '',
              quantity: valueToInput(line.quantity),
              unitCost: valueToInput(line.unitCost),
              supplierReferenceSnapshot: line.supplierReferenceSnapshot ?? '',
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
  const materialsQuery = useQuery({
    queryKey: queryKeys.materials('true'),
    queryFn: () => getMaterialsRequest('true'),
    enabled: open,
  })

  const mutation = useMutation({
    mutationFn: () => {
      const payload = {
        supplierId: form.supplierId,
        workOrderId: form.workOrderId || undefined,
        vehicleId: form.vehicleId || undefined,
        supplierReturnNumber: form.supplierReturnNumber || undefined,
        notes: form.notes || undefined,
        lines: form.lines.map((line) => ({
          materialId: line.materialId || undefined,
          quantity: line.quantity,
          unitCost: line.unitCost || undefined,
          supplierReferenceSnapshot: line.supplierReferenceSnapshot || undefined,
          nameSnapshot: line.nameSnapshot,
        })),
      }
      if (item) {
        return updateSupplierReturnRequest(item.id, payload)
      }
      return createSupplierReturnRequest(payload)
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.supplierReturns })
      await queryClient.invalidateQueries({ queryKey: queryKeys.inventory })
      onOpenChange(false)
    },
  })

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title={item ? 'Editar devolución proveedor' : 'Nueva devolución proveedor'}
      description="Documento logístico de salida de material al proveedor."
      formId="supplier-return-form"
      submitLabel={item ? 'Guardar cambios' : 'Crear devolución'}
      isSubmitting={mutation.isPending}
      submitDisabled={!canWrite || !form.supplierId || form.lines.some((line) => !line.nameSnapshot.trim())}
      errorMessage={mutation.error?.message}
      maxWidthClassName="sm:max-w-5xl"
    >
      <form
        id="supplier-return-form"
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
          <Field label="WO ID">
            <Input
              value={form.workOrderId}
              onChange={(event) => setForm((prev) => ({ ...prev, workOrderId: event.target.value }))}
            />
          </Field>
          <Field label="Vehicle ID">
            <Input
              value={form.vehicleId}
              onChange={(event) => setForm((prev) => ({ ...prev, vehicleId: event.target.value }))}
            />
          </Field>
          <Field label="Nº devolución proveedor">
            <Input
              value={form.supplierReturnNumber}
              onChange={(event) => setForm((prev) => ({ ...prev, supplierReturnNumber: event.target.value }))}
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
              <Select
                className="md:col-span-4"
                value={line.materialId}
                onChange={(event) =>
                  setForm((prev) => ({
                    ...prev,
                    lines: prev.lines.map((current, currentIndex) =>
                      currentIndex === index ? { ...current, materialId: event.target.value } : current,
                    ),
                  }))
                }
              >
                <option value="">Material</option>
                {(materialsQuery.data ?? []).map((material) => (
                  <option key={material.id} value={material.id}>
                    {material.sku ?? '-'} · {material.name}
                  </option>
                ))}
              </Select>
              <Input
                className="md:col-span-3"
                placeholder="Nombre línea"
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
                className="md:col-span-1"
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
              <Input
                className="md:col-span-12"
                placeholder="Referencia proveedor"
                value={line.supplierReferenceSnapshot}
                onChange={(event) =>
                  setForm((prev) => ({
                    ...prev,
                    lines: prev.lines.map((current, currentIndex) =>
                      currentIndex === index ? { ...current, supplierReferenceSnapshot: event.target.value } : current,
                    ),
                  }))
                }
              />
            </div>
          ))}
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={() =>
            setForm((prev) => ({
              ...prev,
              lines: [
                ...prev.lines,
                {
                  materialId: '',
                  quantity: '1',
                  unitCost: '',
                  supplierReferenceSnapshot: '',
                  nameSnapshot: '',
                },
              ],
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
