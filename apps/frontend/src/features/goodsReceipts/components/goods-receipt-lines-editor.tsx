import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import type { Material } from '@/features/materials/model/types'

type GoodsReceiptLineForm = {
  materialId: string
  quantity: string
  unitCost: string
  supplierDiscountPercent: string
  supplierTaxPercent: string
  supplierReferenceSnapshot: string
  nameSnapshot: string
}

export function GoodsReceiptLinesEditor({
  lines,
  materials,
  onChange,
}: {
  lines: GoodsReceiptLineForm[]
  materials: Material[]
  onChange: (lines: GoodsReceiptLineForm[]) => void
}) {
  const updateLine = (index: number, patch: Partial<GoodsReceiptLineForm>) => {
    onChange(lines.map((line, currentIndex) => (currentIndex === index ? { ...line, ...patch } : line)))
  }

  return (
    <div className="space-y-3">
      {lines.map((line, index) => (
        <div key={`${index}-${line.materialId}`} className="grid gap-3 rounded-xl border p-3 md:grid-cols-6">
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
          <Field label="Coste">
            <Input value={line.unitCost} onChange={(event) => updateLine(index, { unitCost: event.target.value })} />
          </Field>
          <Field label="Dto %">
            <Input
              value={line.supplierDiscountPercent}
              onChange={(event) => updateLine(index, { supplierDiscountPercent: event.target.value })}
            />
          </Field>
          <Field label="IVA %">
            <Input
              value={line.supplierTaxPercent}
              onChange={(event) => updateLine(index, { supplierTaxPercent: event.target.value })}
            />
          </Field>
          <Field label="Ref. proveedor" className="md:col-span-3">
            <Input
              value={line.supplierReferenceSnapshot}
              onChange={(event) => updateLine(index, { supplierReferenceSnapshot: event.target.value })}
            />
          </Field>
          <Field label="Nombre snapshot" className="md:col-span-3">
            <Input
              value={line.nameSnapshot}
              onChange={(event) => updateLine(index, { nameSnapshot: event.target.value })}
            />
          </Field>
          <div className="md:col-span-6">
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
            {
              materialId: '',
              quantity: '1',
              unitCost: '',
              supplierDiscountPercent: '',
              supplierTaxPercent: '',
              supplierReferenceSnapshot: '',
              nameSnapshot: '',
            },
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
