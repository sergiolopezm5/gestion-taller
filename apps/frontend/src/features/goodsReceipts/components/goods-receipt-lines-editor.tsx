import { Package } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { LineCell } from '@/features/purchaseOrders/components/line-cell'
import { PURCHASING_LIMITS as L } from '@/features/purchaseOrders/model/limits'
import {
  lineCellA11y,
  lineIndexFromRowId,
  lineRowId,
  type LineFieldErrors,
} from '@/features/purchaseOrders/model/line-fields'
import {
  emptyGoodsReceiptLine,
  type GoodsReceiptLineField,
  type GoodsReceiptLineValues,
} from '@/features/goodsReceipts/model/goods-receipt-form-schema'
import { MaterialLookupInput } from '@/features/workOrderServices/components/material-lookup-input'
import { ReorderableEditableTable } from '@/features/workOrderServices/components/reorderable-editable-table'

function asNumber(value: string | number | null | undefined) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function formatMoney(value: number) {
  return value.toFixed(2)
}

/**
 * Tabla de líneas del albarán. Es un editor controlado (`lines` / `onChange`): el formulario lo
 * conecta con un `Controller` y le pasa los errores de cada celda (`errors`, de `formState.errors`).
 * `onFieldBlur` avisa de qué campo se acaba de dejar para validarlo al salir.
 */
export function GoodsReceiptLinesEditor({
  lines,
  onChange,
  errors,
  onFieldBlur,
}: {
  lines: GoodsReceiptLineValues[]
  onChange: (lines: GoodsReceiptLineValues[]) => void
  errors?: Array<LineFieldErrors<GoodsReceiptLineField> | undefined>
  onFieldBlur?: (index: number, field: GoodsReceiptLineField) => void
}) {
  const updateLine = (index: number, patch: Partial<GoodsReceiptLineValues>) => {
    onChange(lines.map((line, currentIndex) => (currentIndex === index ? { ...line, ...patch } : line)))
  }

  /** Props comunes de una celda: error, accesibilidad y validación al salir. */
  const cell = (index: number, field: GoodsReceiptLineField) => {
    const message = errors?.[index]?.[field]
    const errorId = `gr-line-${index}-${field}-error`
    return { message, errorId, a11y: lineCellA11y(errorId, message), blur: () => onFieldBlur?.(index, field) }
  }
  const textCell = (index: number, field: GoodsReceiptLineField, value: string, options: { max?: number; numeric?: boolean } = {}) => {
    const { message, errorId, a11y, blur } = cell(index, field)
    return (
      <LineCell key={`${field}-${index}`} errorId={errorId} message={message}>
        <Input
          value={value}
          maxLength={options.max}
          inputMode={options.numeric ? 'decimal' : undefined}
          onChange={(event) => updateLine(index, { [field]: event.target.value })}
          onBlur={blur}
          {...a11y}
        />
      </LineCell>
    )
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
          const ref = cell(index, 'oemReferenceSnapshot')
          const name = cell(index, 'nameSnapshot')

          return {
            id: lineRowId(index),
            onDelete: () =>
              onChange(lines.length === 1 ? lines : lines.filter((_, currentIndex) => currentIndex !== index)),
            cells: [
              <LineCell key={`ref-${index}`} errorId={ref.errorId} message={ref.message}>
                <MaterialLookupInput
                  value={line.oemReferenceSnapshot}
                  searchBy="sku"
                  dropdownWidth={360}
                  maxLength={L.reference}
                  onInputChange={(value) => updateLine(index, { oemReferenceSnapshot: value })}
                  onFreeTextChange={(value) => updateLine(index, { oemReferenceSnapshot: value })}
                  onBlurCommit={ref.blur}
                  onPick={(item) =>
                    updateLine(index, {
                      materialId: item.materialId,
                      oemReferenceSnapshot: item.sku ?? '',
                      nameSnapshot: line.nameSnapshot || item.name,
                    })
                  }
                  {...ref.a11y}
                />
              </LineCell>,
              <LineCell key={`name-${index}`} errorId={name.errorId} message={name.message}>
                <MaterialLookupInput
                  value={line.nameSnapshot}
                  searchBy="name"
                  dropdownWidth={420}
                  multiline
                  maxLength={L.lineName}
                  onInputChange={(value) => updateLine(index, { nameSnapshot: value })}
                  onFreeTextChange={(value) => updateLine(index, { nameSnapshot: value })}
                  onBlurCommit={name.blur}
                  onPick={(item) =>
                    updateLine(index, {
                      materialId: item.materialId,
                      oemReferenceSnapshot: item.sku ?? '',
                      nameSnapshot: item.name,
                    })
                  }
                  {...name.a11y}
                />
                {line.isUnexpected ? (
                  <span className="text-xs font-medium uppercase tracking-wide text-warning">Línea inesperada</span>
                ) : null}
              </LineCell>,
              textCell(index, 'supplierReferenceSnapshot', line.supplierReferenceSnapshot, { max: L.reference }),
              textCell(index, 'quantity', line.quantity, { numeric: true }),
              textCell(index, 'unitCost', line.unitCost, { numeric: true }),
              textCell(index, 'supplierDiscountPercent', line.supplierDiscountPercent, { numeric: true }),
              textCell(index, 'supplierTaxPercent', line.supplierTaxPercent, { numeric: true }),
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
              .map((id) => lines[lineIndexFromRowId(id)] ?? null)
              .filter((line): line is GoodsReceiptLineValues => Boolean(line)),
          )
        }
        addLabel="Añadir Material"
        onAdd={() => onChange([...lines, emptyGoodsReceiptLine(true)])}
      />
    </div>
  )
}
