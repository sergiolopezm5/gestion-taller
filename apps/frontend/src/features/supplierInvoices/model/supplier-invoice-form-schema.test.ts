import { describe, expect, it } from 'vitest'
import {
  buildSupplierInvoicePayload,
  computedTotals,
  emptyInvoiceLine,
  supplierInvoiceDefaults,
  supplierInvoiceFormSchema,
  type SupplierInvoiceFormValues,
} from '@/features/supplierInvoices/model/supplier-invoice-form-schema'

const base = (): SupplierInvoiceFormValues => ({ ...supplierInvoiceDefaults(null), supplierId: 's1' })
const line = (patch: Partial<ReturnType<typeof emptyInvoiceLine>> = {}) => ({
  ...emptyInvoiceLine(),
  nameSnapshot: 'Filtro',
  unitCost: '10',
  quantity: '2',
  ...patch,
})
const issues = (values: SupplierInvoiceFormValues) => {
  const result = supplierInvoiceFormSchema.safeParse(values)
  return result.success ? [] : result.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message }))
}

describe('supplierInvoiceFormSchema (T-0060)', () => {
  it('factura manual sin líneas: un importe «abc» se rechaza en su campo; vacío y decimales pasan', () => {
    expect(issues({ ...base(), totalNet: 'abc' }).map((i) => i.path)).toEqual(['totalNet'])
    expect(issues({ ...base(), totalTax: '1,5x', totalGross: '12.3.4' }).map((i) => i.path)).toEqual(['totalTax', 'totalGross'])
    expect(issues({ ...base(), totalNet: '100.50', totalTax: '21', totalGross: '121.5' })).toEqual([])
    expect(issues(base())).toEqual([])
  })

  it('con líneas, los totales manuales no se validan (se calculan)', () => {
    expect(issues({ ...base(), totalNet: 'abc', lines: [line()] })).toEqual([])
  })

  it('línea: nombre vacío, cantidad vacía, precio negativo y descuento > 100 fallan en su ruta', () => {
    const paths = issues({
      ...base(),
      lines: [line({ nameSnapshot: '  ' }), line({ quantity: '' }), line({ unitCost: '-1' }), line({ supplierDiscountPercent: '101' })],
    }).map((i) => i.path)
    expect(paths).toContain('lines.0.nameSnapshot')
    expect(paths).toContain('lines.1.quantity')
    expect(paths).toContain('lines.2.unitCost')
    expect(paths).toContain('lines.3.supplierDiscountPercent')
  })

  it('límites: nombre de línea 200 y número de factura 60', () => {
    expect(issues({ ...base(), lines: [line({ nameSnapshot: 'a'.repeat(200) })] })).toEqual([])
    expect(issues({ ...base(), lines: [line({ nameSnapshot: 'a'.repeat(201) })] }).map((i) => i.path)).toEqual(['lines.0.nameSnapshot'])
    expect(issues({ ...base(), invoiceNumber: 'a'.repeat(61) }).map((i) => i.path)).toEqual(['invoiceNumber'])
  })

  it('sin proveedor: error en supplierId', () => {
    expect(issues({ ...base(), supplierId: '' }).map((i) => i.path)).toEqual(['supplierId'])
  })
})

describe('buildSupplierInvoicePayload / computedTotals (T-0060)', () => {
  it('totales calculados con decimales: 3 x 0.10 con 21% de IVA', () => {
    const totals = computedTotals([line({ quantity: '3', unitCost: '0.10', supplierTaxPercent: '21' })])
    expect(totals).toEqual({ totalNet: '0.30', totalTax: '0.06', totalGross: '0.36' })
  })

  it('con líneas se envían los totales calculados, no los manuales', () => {
    const payload = buildSupplierInvoicePayload(
      { ...base(), totalNet: '999', lines: [line({ quantity: '2', unitCost: '10', supplierTaxPercent: '10' })] },
      { isEditing: false, linesChanged: true },
    )
    expect(payload.totalNet).toBe('20.00')
    expect(payload.totalTax).toBe('2.00')
    expect(payload.totalGross).toBe('22.00')
  })

  it('sin líneas se envían los manuales y los vacíos van como undefined', () => {
    const payload = buildSupplierInvoicePayload({ ...base(), totalNet: '50', totalTax: '' }, { isEditing: false, linesChanged: false })
    expect(payload.totalNet).toBe('50')
    expect(payload.totalTax).toBeUndefined()
    expect(payload.lines).toBeUndefined()
  })

  it('en edición las líneas solo van si cambiaron', () => {
    const values = { ...base(), lines: [line()] }
    expect(buildSupplierInvoicePayload(values, { isEditing: true, linesChanged: false }).lines).toBeUndefined()
    expect(buildSupplierInvoicePayload(values, { isEditing: true, linesChanged: true }).lines).toHaveLength(1)
  })

  it('applyStock solo con líneas sin albarán', () => {
    const withReceipt = { ...base(), applyStock: true, lines: [line({ goodsReceiptLineId: 'g1' })] }
    expect(buildSupplierInvoicePayload(withReceipt, { isEditing: false, linesChanged: true }).applyStock).toBeUndefined()
    const free = { ...base(), applyStock: true, lines: [line()] }
    expect(buildSupplierInvoicePayload(free, { isEditing: false, linesChanged: true }).applyStock).toBe(true)
  })
})
