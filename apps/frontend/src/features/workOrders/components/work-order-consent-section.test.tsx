// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import { WorkOrderReadOnlyContext } from '@/features/workOrders/model/work-order-read-only-context'
import type { WorkOrderDetail } from '@/features/workOrders/model/types'
import { WorkOrderConsentSection } from './work-order-consent-section'

vi.mock('@/features/workOrders/components/signature-pad-field', () => ({
  SignaturePadField: () => <div data-testid="signature-pad" />,
}))
vi.mock('@/features/workOrders/api/work-orders-api', () => ({
  captureWorkOrderConsentRequest: vi.fn(),
}))

const order = {
  id: 'wo1',
  customer: { name: 'Ana Pérez', phone: '600000000' },
  consent: null,
} as unknown as WorkOrderDetail

function renderSection(readOnly = false, value: WorkOrderDetail = order) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <WorkOrderReadOnlyContext.Provider value={readOnly}>
        <WorkOrderConsentSection order={value} />
      </WorkOrderReadOnlyContext.Provider>
    </QueryClientProvider>,
  )
}

describe('WorkOrderConsentSection', () => {
  it('pendiente: arranca plegada en una línea y se despliega con el formulario completo', async () => {
    const user = userEvent.setup()
    renderSection()

    const header = screen.getByRole('button', { name: /Consentimiento pendiente/ })
    expect(header).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByTestId('signature-pad')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Guardar firma' })).not.toBeInTheDocument()

    await user.click(header)
    expect(header).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByLabelText('Nombre del firmante')).toHaveValue('Ana Pérez')
    expect(screen.getByTestId('signature-pad')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar firma' })).toBeDisabled()

    await user.click(header)
    expect(screen.queryByTestId('signature-pad')).not.toBeInTheDocument()
  })

  it('en una OT facturada (solo lectura) no aparece si está pendiente', () => {
    const { container } = renderSection(true)
    expect(container).toBeEmptyDOMElement()
  })

  it('firmada: muestra el resumen de la firma', () => {
    renderSection(false, {
      ...order,
      consent: { signerName: 'Ana Pérez', signedAt: '2026-12-10T09:00:00Z', signatureImageDataUrl: 'data:image/png;base64,x' },
    } as unknown as WorkOrderDetail)
    expect(screen.getByText('Consentimiento firmado')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Consentimiento pendiente/ })).not.toBeInTheDocument()
  })
})
