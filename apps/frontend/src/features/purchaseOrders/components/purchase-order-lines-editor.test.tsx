// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { setMobileViewport } from '@/test/setup'
import { PurchaseOrderLinesEditor } from './purchase-order-lines-editor'

vi.mock('@/features/workOrderServices/components/material-lookup-input', () => ({
  MaterialLookupInput: ({ value }: { value: string }) => <input defaultValue={value} />,
}))

const line = {
  materialId: 'm1',
  estimatedReferenceSnapshot: 'F-1',
  quantity: '2',
  unitCost: '10',
  supplierDiscountPercent: '',
  supplierTaxPercent: '21',
  supplierReferenceSnapshot: '',
  nameSnapshot: 'Filtro',
}

describe('PurchaseOrderLinesEditor · sigue con su fila de añadir aparte', () => {
  it('escritorio: la fila de «Añadir Material» es propia, sin totales de la OT', () => {
    setMobileViewport(false)
    const onChange = vi.fn()
    render(<PurchaseOrderLinesEditor lines={[line]} onChange={onChange} />)
    const add = screen.getByRole('button', { name: 'Añadir Material' })
    const row = add.closest('tr')!
    // Fila propia: solo el botón, sin resumen de totales.
    expect(row.textContent?.trim()).toBe('Añadir Material')
    expect(row.parentElement!.lastElementChild).toBe(row)
    fireEvent.click(add)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange.mock.calls[0][0]).toHaveLength(2)
  })

  it('móvil: sin tarjetas, mantiene la tabla con su fila de añadir aparte', () => {
    setMobileViewport(true)
    render(<PurchaseOrderLinesEditor lines={[line]} onChange={vi.fn()} />)
    const add = screen.getByRole('button', { name: 'Añadir Material' })
    expect(add.textContent).toContain('Añadir Material')
    expect(add.closest('tr')!.textContent?.trim()).toBe('Añadir Material')
    setMobileViewport(false)
  })
})
