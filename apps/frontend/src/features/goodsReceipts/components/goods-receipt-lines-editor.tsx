import { Package } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { MaterialLookupInput } from '@/features/workOrderServices/components/material-lookup-input'
import { ReorderableEditableTable } from '@/features/workOrderServices/components/reorderable-editable-table'

type GoodsReceiptLineForm = {
  materialId: string
  purchaseOrderLineId: string
  purchaseRequestLineId: string
  oemReferenceSnapshot: string
  quantity: string
  unitCost: string
  supplierDiscountPercent: string
  supplierTaxPercent: string
  supplierReferenceSnapshot: string
  nameSnapshot: string
  isUnexpected: boolean
}

function asNumber(value: string | number | null | undefined) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function formatMoney(value: number) {
  return value.toFixed(2)
}

export function GoodsReceiptLinesEditor({
  lines,
  onChange,
}: {
  lines: GoodsReceiptLineForm[]
  onChange: (lines: GoodsReceiptLineForm[]) => void
}) {
  const updateLine = (index: number, patch: Partial<GoodsReceiptLineForm>) => {
    onChange(lines.map((line, currentIndex) => (currentIndex === index ? { ...line, ...patch } : line)))
  }

  return (
    <div className="space-y-2">
      <ReorderableEditableTable
        icon={<Package className="h-4 w-4" />}
        columns={[
          { key: 'ref', header: 'Referencia', width: '14%', minWidthPx: 150 },
          { key: 'name', header: 'Material', width: '20%', minWidthPx: 220, multiline: true, cellClassName: 'min-w-0' },
          { key: 'supplierRef', header: 'Ref. proveedor', width: '12%', minWidthPx: 140 },
          { key: 'qty', header: 'Cantidad', width: '7%', minWidthPx: 90 },
          { key: 'cost', header: 'Precio', width: '8%', minWidthPx: 100 },
          { key: 'discount', header: 'Dto %', width: '6%', minWidthPx: 80 },
          { key: 'tax', header: 'IVA %', width: '6%', minWidthPx: 80 },
          { key: 'unitNet', header: 'P. unit. neto', width: '9%', minWidthPx: 120 },
          { key: 'totalNet', header: 'Total neto', width: '9%', minWidthPx: 120 },
          { key: 'totalGross', header: 'Total bruto', width: '9%', minWidthPx: 120 },
        ]}
        rows={lines.map((line, index) => {
          const qty = asNumber(line.quantity)
          const unitCost = asNumber(line.unitCost)
          const discountPercent = asNumber(line.supplierDiscountPercent)
          const taxPercent = asNumber(line.supplierTaxPercent)
          const unitNet = unitCost * (1 - discountPercent / 100)
          const totalNet = qty * unitNet
          const totalGross = totalNet * (1 + taxPercent / 100)

          return {
            id: `line-${index}`,
            onDelete: () =>
              onChange(lines.length === 1 ? lines : lines.filter((_, currentIndex) => currentIndex !== index)),
            cells: [
              <MaterialLookupInput
                key={`ref-${index}`}
                value={line.oemReferenceSnapshot}
                searchBy="sku"
                dropdownWidth={360}
                onInputChange={(value) => updateLine(index, { oemReferenceSnapshot: value })}
                onFreeTextChange={(value) => updateLine(index, { oemReferenceSnapshot: value })}
                onPick={(item) =>
                  updateLine(index, {
                    materialId: item.materialId,
                    oemReferenceSnapshot: item.sku,
                    nameSnapshot: line.nameSnapshot || item.name,
                  })
                }
              />,
              <div className="space-y-1">
                <MaterialLookupInput
                  key={`name-${index}`}
                  value={line.nameSnapshot}
                  searchBy="name"
                  dropdownWidth={420}
                  multiline
                  onInputChange={(value) => updateLine(index, { nameSnapshot: value })}
                  onFreeTextChange={(value) => updateLine(index, { nameSnapshot: value })}
                  onPick={(item) =>
                    updateLine(index, {
                      materialId: item.materialId,
                      oemReferenceSnapshot: item.sku,
                      nameSnapshot: item.name,
                    })
                  }
                />
                {line.isUnexpected ? (
                  <span className="text-[10px] uppercase tracking-wide text-amber-700">
                    Línea inesperada
                  </span>
                ) : null}
              </div>,
              <Input
                key={`supplierRef-${index}`}
                value={line.supplierReferenceSnapshot}
                onChange={(event) => updateLine(index, { supplierReferenceSnapshot: event.target.value })}
              />,
              <Input key={`qty-${index}`} value={line.quantity} onChange={(event) => updateLine(index, { quantity: event.target.value })} />,
              <Input key={`cost-${index}`} value={line.unitCost} onChange={(event) => updateLine(index, { unitCost: event.target.value })} />,
              <Input
                key={`discount-${index}`}
                value={line.supplierDiscountPercent}
                onChange={(event) => updateLine(index, { supplierDiscountPercent: event.target.value })}
              />,
              <Input key={`tax-${index}`} value={line.supplierTaxPercent} onChange={(event) => updateLine(index, { supplierTaxPercent: event.target.value })} />,
              <span key={`unitNet-${index}`} className="block h-8 rounded-md border bg-muted/20 px-2 py-1.5 text-xs">
                {formatMoney(unitNet)}
              </span>,
              <span key={`totalNet-${index}`} className="block h-8 rounded-md border bg-muted/20 px-2 py-1.5 text-xs">
                {formatMoney(totalNet)}
              </span>,
              <span key={`totalGross-${index}`} className="block h-8 rounded-md border bg-muted/20 px-2 py-1.5 text-xs">
                {formatMoney(totalGross)}
              </span>,
            ],
          }
        })}
        onReorder={(orderedIds) =>
          onChange(
            orderedIds
              .map((id) => {
                const index = Number(id.replace('line-', ''))
                return Number.isInteger(index) && index >= 0 ? lines[index] : null
              })
              .filter((line): line is GoodsReceiptLineForm => Boolean(line)),
          )
        }
        addLabel="Añadir Material"
        onAdd={() =>
          onChange([
            ...lines,
            {
              materialId: '',
              purchaseOrderLineId: '',
              purchaseRequestLineId: '',
              oemReferenceSnapshot: '',
              quantity: '1',
              unitCost: '',
              supplierDiscountPercent: '',
              supplierTaxPercent: '',
              supplierReferenceSnapshot: '',
              nameSnapshot: '',
              isUnexpected: true,
            },
          ])
        }
      />
    </div>
  )
}
