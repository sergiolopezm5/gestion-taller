import { describe, expect, it } from 'vitest'
import {
  calculateLaborNetSubtotal,
  calculatePartNetSubtotal,
  calculatePricingTotals,
  laborPricingLine,
  partPricingLine,
} from './work-order-pricing'

const labor = (over: Record<string, unknown> = {}) => ({
  billedMinutes: 90,
  rateSnapshot: '40',
  discountPercent: null,
  subtotalSnapshot: '60',
  ...over,
})
const part = (over: Record<string, unknown> = {}) => ({
  quantity: '2',
  unitPriceSnapshot: '10',
  saleUnitPriceSnapshot: '10',
  subtotalSnapshot: '20',
  ...over,
})

describe('totales de la OT', () => {
  it('el neto es la suma de las líneas y el IVA se aplica sobre el neto', () => {
    const lines = [laborPricingLine(labor()), laborPricingLine(labor({ subtotalSnapshot: '40', billedMinutes: 60 })), partPricingLine(part())]
    const totals = calculatePricingTotals(lines, 21)
    expect(totals.subtotal).toBeCloseTo(120, 5)
    expect(totals.tax).toBeCloseTo(25.2, 5)
    expect(totals.total).toBeCloseTo(145.2, 5)
  })

  it('M.O. con descuento: neto con descuento y descuento aparte', () => {
    // 90 min a 40 EUR/h = 60 de base; 10 % de dto. = 54 neto
    const net = calculateLaborNetSubtotal({ billedMinutes: 90, hourlyRate: '40', discountPercent: '10' })
    expect(net).toBeCloseTo(54, 5)
    const totals = calculatePricingTotals([laborPricingLine(labor({ discountPercent: '10', subtotalSnapshot: String(net) }))], 0)
    expect(totals.subtotal).toBeCloseTo(54, 5)
    expect(totals.discount).toBeCloseTo(6, 5)
    expect(totals.subtotalBeforeDiscount).toBeCloseTo(60, 5)
  })

  it('material con descuento: descuento = base - neto', () => {
    const net = calculatePartNetSubtotal({ quantity: '3', unitPrice: '10', discountPercent: '20' })
    expect(net).toBeCloseTo(24, 5)
    const line = partPricingLine(part({ quantity: '3', subtotalSnapshot: String(net) }))
    expect(line.discount).toBeCloseTo(6, 5)
  })

  it('líneas sin precio (subtotal nulo) cuentan 0 y no rompen el total', () => {
    const lines = [
      laborPricingLine(labor({ rateSnapshot: null, subtotalSnapshot: null })),
      partPricingLine(part({ unitPriceSnapshot: null, saleUnitPriceSnapshot: null, subtotalSnapshot: null })),
      partPricingLine(part()),
    ]
    const totals = calculatePricingTotals(lines, 21)
    expect(totals.subtotal).toBe(20)
    expect(totals.total).toBeCloseTo(24.2, 5)
  })

  it('impuesto nulo: IVA 0 y total = neto', () => {
    const totals = calculatePricingTotals([partPricingLine(part())], null)
    expect(totals.tax).toBe(0)
    expect(totals.total).toBe(20)
  })

  it('sin líneas todo es 0', () => {
    expect(calculatePricingTotals([], 21)).toEqual({
      subtotalBeforeDiscount: 0,
      discount: 0,
      subtotal: 0,
      tax: 0,
      total: 0,
    })
  })
})
