// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LinkReceiptsDialog } from '@/features/supplierInvoices/components/link-receipts-dialog'
import type { GoodsReceipt } from '@/features/goodsReceipts/model/types'
import type { SupplierInvoice } from '@/features/supplierInvoices/model/types'
import { ApiError } from '@/shared/api/http-client'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'

const link = vi.fn()
vi.mock('@/features/supplierInvoices/api/supplier-invoices-api', () => ({
  linkSupplierInvoiceReceiptsRequest: (...args: unknown[]) => link(...args),
}))

const invoice = { id: 'inv1', supplierId: 's1' } as unknown as SupplierInvoice
const receipts = [
  { id: 'g1', supplierId: 's1', internalNumber: 'AL-1', supplierDeliveryNoteNumber: 'A-1', lines: [{}] },
  { id: 'g2', supplierId: 's1', internalNumber: 'AL-2', supplierDeliveryNoteNumber: null, lines: [{}, {}] },
  { id: 'g3', supplierId: 's2', internalNumber: 'AL-3', supplierDeliveryNoteNumber: null, lines: [] },
] as unknown as GoodsReceipt[]

function setup(list = receipts) {
  const onOpenChange = vi.fn()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <AppAlertProvider>
        <LinkReceiptsDialog open canWrite invoice={invoice} receipts={list} onOpenChange={onOpenChange} />
      </AppAlertProvider>
    </QueryClientProvider>,
  )
  return { onOpenChange, submit: () => fireEvent.click(screen.getByRole('button', { name: 'Vincular' })) }
}

beforeEach(() => {
  link.mockReset()
  link.mockResolvedValue({})
})

describe('LinkReceiptsDialog (T-0060)', () => {
  it('solo enseña albaranes del mismo proveedor', () => {
    setup()
    expect(screen.getByText('AL-1')).toBeInTheDocument()
    expect(screen.getByText('AL-2')).toBeInTheDocument()
    expect(screen.queryByText('AL-3')).toBeNull()
  })

  it('sin ninguno marcado: error «Selecciona al menos un albarán», foco en el grupo y no se envía', async () => {
    const { submit } = setup()
    submit()
    expect(await screen.findByText('Selecciona al menos un albarán')).toBeInTheDocument()
    expect(link).not.toHaveBeenCalled()
  })

  it('marcar dos y vincular manda sus ids', async () => {
    const { submit, onOpenChange } = setup()
    const boxes = screen.getAllByRole('checkbox')
    fireEvent.click(boxes[0])
    fireEvent.click(boxes[1])
    submit()
    await waitFor(() => expect(link).toHaveBeenCalledWith('inv1', { goodsReceiptIds: ['g1', 'g2'] }))
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })

  it('desmarcar el último deja de nuevo el error', async () => {
    const { submit } = setup()
    const box = screen.getAllByRole('checkbox')[0]
    fireEvent.click(box)
    fireEvent.click(box)
    submit()
    expect(await screen.findByText('Selecciona al menos un albarán')).toBeInTheDocument()
  })

  it('un 400 con goodsReceiptIds.0 acaba en el campo de albaranes; otro campo, en el banner', async () => {
    link.mockRejectedValueOnce(new ApiError('Id no válido', 400, { statusCode: 400, errors: [{ field: 'goodsReceiptIds.0', message: 'Id no válido' }] }))
    const { submit } = setup()
    fireEvent.click(screen.getAllByRole('checkbox')[0])
    submit()
    expect(await screen.findByText('Id no válido')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Albaranes disponibles' })).toBeInTheDocument()
    link.mockRejectedValueOnce(new ApiError('Otro fallo', 400, { statusCode: 400, errors: [{ field: 'otro', message: 'Otro fallo' }] }))
    submit()
    expect(await screen.findByText('Otro fallo')).toBeInTheDocument()
  })

  it('sin albaranes compatibles: aviso y botón deshabilitado', () => {
    setup([receipts[2]])
    expect(screen.getByText('No hay albaranes compatibles para esta factura.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Vincular' })).toBeDisabled()
  })
})
