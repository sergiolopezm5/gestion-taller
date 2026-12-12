// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { setMobileViewport } from '@/test/setup'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'
import type { WorkOrderPart } from '@/features/workOrderParts/model/types'
import type { WorkOrderServiceLabor } from '@/features/workOrderServices/model/types'
import { WorkOrderTotalsBar } from './work-order-pricing-summary'

const labors = [
  { id: 'l1', billedMinutes: 60, rateSnapshot: '40', discountPercent: null, subtotalSnapshot: '40' },
  { id: 'l2', billedMinutes: 30, rateSnapshot: '40', discountPercent: null, subtotalSnapshot: '20' },
] as unknown as WorkOrderServiceLabor[]
const parts = [
  { id: 'p1', quantity: '2', unitPriceSnapshot: '10', saleUnitPriceSnapshot: '10', subtotalSnapshot: '20' },
] as unknown as WorkOrderPart[]

// Neto 80, IVA 21 % = 16,80, total 96,80
function value(label: string) {
  const dt = screen.getByText(label, { selector: 'dt' })
  return dt.parentElement!.querySelector('dd')!.textContent!.replace(/\s/g, ' ')
}

describe('WorkOrderTotalsBar', () => {
  it('escritorio: neto, IVA y total son la suma de las líneas', () => {
    setMobileViewport(false)
    render(<WorkOrderTotalsBar labors={labors} parts={parts} taxPercent={21} />)
    expect(value('Neto')).toMatch(/80,00/)
    expect(value('IVA')).toMatch(/16,80/)
    expect(value('Total')).toMatch(/96,80/)
  })

  it('no es sticky: va como línea de la barra superior', () => {
    setMobileViewport(false)
    const { container } = render(<WorkOrderTotalsBar labors={labors} parts={parts} taxPercent={21} />)
    expect(container.querySelector('.sticky, .work-totals-bar')).toBeNull()
  })

  it('sin impuesto por defecto: IVA 0 y total = neto', () => {
    setMobileViewport(false)
    render(<WorkOrderTotalsBar labors={labors} parts={parts} taxPercent={null} />)
    expect(value('IVA')).toMatch(/0,00/)
    expect(value('Total')).toMatch(/80,00/)
  })

  it('sin líneas: todo a cero', () => {
    setMobileViewport(false)
    render(<WorkOrderTotalsBar labors={[]} parts={[]} taxPercent={21} />)
    expect(value('Total')).toMatch(/0,00/)
  })

  it('móvil: una línea con el total y el desglose al pulsarla', async () => {
    setMobileViewport(true)
    render(
      <AppAlertProvider>
        <WorkOrderTotalsBar labors={labors} parts={parts} taxPercent={21} />
      </AppAlertProvider>,
    )
    const button = screen.getByRole('button', { name: 'Ver desglose de importes' })
    expect(button.textContent).toMatch(/Total OT/)
    expect(button.textContent).toMatch(/96,80/)
    fireEvent.click(button)
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('IVA').parentElement!.textContent).toMatch(/16,80/)
    setMobileViewport(false)
  })
})
