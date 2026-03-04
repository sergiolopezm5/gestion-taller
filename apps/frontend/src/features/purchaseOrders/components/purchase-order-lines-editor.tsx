import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import type { Material } from '@/features/materials/model/types'

type PurchaseOrderLineForm = {
  materialId: string
  quantity: string
  unitCost: string
  supplierReferenceSnapshot: string
  nameSnapshot: string
}

export function PurchaseOrderLinesEditor({
  lines,
  materials,
  onChange,
}: {
  lines: PurchaseOrderLineForm[]
  materials: Material[]
  onChange: (lines: PurchaseOrderLineForm[]) => void
}) {
  const updateLine = (index: number, patch: Partial<PurchaseOrderLineForm>) => {
    onChange(lines.map((line, currentIndex) => (currentIndex === index ? { ...line, ...patch } : line)))
  }

  return (
    <div className="space-y-3">
      {lines.map((line, index) => (
        <div key={`${index}-${line.materialId}`} className="grid gap-3 rounded-xl border p-3 md:grid-cols-5">
          <div className="space-y-1 md:col-span-2">
            <label className="text-sm font-medium">Producto</label>
            <Select
              value={line.materialId}
              onChange={(event) => {
                const selected = materials.find((item) => item.id === event.target.value)
                updateLine(index, {
                  materialId: event.target.value,
                  nameSnapshot: selected?.name ?? line.nameSnapshot,
                })
              }}
            >
              <option value="">Seleccionar</option>
              {materials.map((material) => (
                <option key={material.id} value={material.id}>
                  {(material.sku || 'Sin SKU')} · {material.name}
                </option>
              ))}
            </Select>
          </div>
          <Field label="Cantidad">
            <Input value={line.quantity} onChange={(event) => updateLine(index, { quantity: event.target.value })} />
          </Field>
          <Field label="Coste unitario">
            <Input value={line.unitCost} onChange={(event) => updateLine(index, { unitCost: event.target.value })} />
          </Field>
          <Field label="Ref. proveedor">
            <Input
              value={line.supplierReferenceSnapshot}
              onChange={(event) => updateLine(index, { supplierReferenceSnapshot: event.target.value })}
            />
          </Field>
          <Field label="Nombre snapshot" className="md:col-span-5">
            <Input
              value={line.nameSnapshot}
              onChange={(event) => updateLine(index, { nameSnapshot: event.target.value })}
            />
          </Field>
          <div className="md:col-span-5">
            <Button
              type="button"
              variant="ghost"
              onClick={() => onChange(lines.filter((_, currentIndex) => currentIndex !== index))}
              disabled={lines.length === 1}
            >
              Quitar linea
            </Button>
          </div>
        </div>
      ))}

      <Button
        type="button"
        variant="outline"
        onClick={() =>
          onChange([
            ...lines,
            { materialId: '', quantity: '1', unitCost: '', supplierReferenceSnapshot: '', nameSnapshot: '' },
          ])
        }
      >
        Agregar linea
      </Button>
    </div>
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
