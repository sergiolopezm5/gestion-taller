// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { captureWorkOrderConsentRequest } from '@/features/workOrders/api/work-orders-api'
import type { WorkOrderDetail } from '@/features/workOrders/model/types'
import { ApiError } from '@/shared/api/http-client'
import { WorkOrderConsentSection } from './work-order-consent-section'

vi.mock('@/features/workOrders/components/signature-pad-field', () => ({
  SignaturePadField: ({ onChange }: { onChange: (dataUrl: string | null) => void }) => (
    <button type="button" onClick={() => onChange('data:image/png;base64,AAAA')}>
      Firmar
    </button>
  ),
}))
vi.mock('@/features/workOrders/api/work-orders-api', () => ({ captureWorkOrderConsentRequest: vi.fn() }))

const order = { id: 'wo1', customer: { name: 'Ana Pérez', phone: '600000000' }, consent: null } as unknown as WorkOrderDetail

function badRequest(errors: Array<{ field: string; message: string }>) {
  return new ApiError(errors[0].message, 400, { statusCode: 400, errors })
}

async function setup() {
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}>
      <WorkOrderConsentSection order={order} />
    </QueryClientProvider>,
  )
  await user.click(screen.getByRole('button', { name: /Consentimiento pendiente/ }))
  await user.click(screen.getByRole('button', { name: 'Firmar' }))
  return { user, signer: () => screen.getByLabelText('Nombre del firmante'), save: () => user.click(screen.getByRole('button', { name: 'Guardar firma' })) }
}

beforeEach(() => {
  vi.mocked(captureWorkOrderConsentRequest).mockReset()
})

describe('WorkOrderConsentSection · formulario (T-0059)', () => {
  it('firmante: maxLength 200 y contador N/200', async () => {
    const { user, signer } = await setup()
    expect(signer()).toHaveAttribute('maxLength', '200')
    await user.clear(signer())
    await user.paste('a'.repeat(250))
    expect((signer() as HTMLInputElement).value).toHaveLength(200)
    expect(screen.getByText('200/200')).toBeInTheDocument()
  })

  it('un 400 con errors[{field:"signerName"}] acaba bajo el firmante y no en el aviso', async () => {
    vi.mocked(captureWorkOrderConsentRequest).mockRejectedValue(badRequest([{ field: 'signerName', message: 'Firmante no válido' }]))
    const { save, signer } = await setup()
    await save()
    expect(await screen.findByText('Firmante no válido')).toBeInTheDocument()
    expect(signer()).toHaveAttribute('aria-invalid', 'true')
    expect(screen.queryByRole('alert')).toBeNull()
    await waitFor(() => expect(signer()).toHaveFocus())
  })

  it('un 400 con otro campo (signatureImageDataUrl) va al aviso de abajo', async () => {
    vi.mocked(captureWorkOrderConsentRequest).mockRejectedValue(
      badRequest([{ field: 'signatureImageDataUrl', message: 'Firma demasiado grande' }]),
    )
    const { save } = await setup()
    await save()
    expect(await screen.findByRole('alert')).toHaveTextContent('Firma demasiado grande')
  })
})
