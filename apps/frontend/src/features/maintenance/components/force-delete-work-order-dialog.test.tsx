// @vitest-environment jsdom
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ForceDeleteWorkOrderDialog } from '@/features/maintenance/components/force-delete-work-order-dialog'
import { DANGER_CONFIRMATION_WORD, type WorkOrderDeletionImpact } from '@/features/maintenance/model/types'
import { badRequest, renderApp } from '@/test/render-app'

const forceDeleteWorkOrderRequest = vi.fn()
vi.mock('@/features/maintenance/api/maintenance-api', () => ({
  forceDeleteWorkOrderRequest: (...args: unknown[]) => forceDeleteWorkOrderRequest(...args),
}))

const IMPACT = {
  id: 'w1',
  internalNumber: '42',
  invoiced: true,
  invoiceNumber: 'F-1',
  documents: [{ type: 'PURCHASE_ORDER', id: 'd1', internalNumber: 'PED-1', status: null }],
  consumedParts: 2,
  timeEntries: 1,
} as unknown as WorkOrderDeletionImpact

function setup() {
  const onDeleted = vi.fn()
  const user = userEvent.setup()
  renderApp(<ForceDeleteWorkOrderDialog impact={IMPACT} onOpenChange={vi.fn()} onDeleted={onDeleted} />)
  return {
    user,
    onDeleted,
    confirmation: screen.getByLabelText(`Escribe ${DANGER_CONFIRMATION_WORD} para confirmar`) as HTMLInputElement,
    submit: () => user.click(screen.getByRole('button', { name: 'Eliminar definitivamente' })),
  }
}

beforeEach(() => {
  forceDeleteWorkOrderRequest.mockReset()
})

describe('ForceDeleteWorkOrderDialog (T-0061)', () => {
  it('palabra mal: error en su campo, foco y no se borra nada', async () => {
    const { user, confirmation, submit } = setup()
    await user.type(confirmation, 'borra')
    await user.tab()
    await waitFor(() => expect(confirmation).toHaveAttribute('aria-invalid', 'true'))
    expect(screen.getAllByText(`Escribe ${DANGER_CONFIRMATION_WORD} para confirmar`)).toHaveLength(2)
    await submit()
    await waitFor(() => expect(confirmation).toHaveFocus())
    expect(forceDeleteWorkOrderRequest).not.toHaveBeenCalled()
  })

  it('enviar vacío: error y foco en la confirmación', async () => {
    const { confirmation, submit } = setup()
    await submit()
    await waitFor(() => expect(confirmation).toHaveFocus())
    expect(forceDeleteWorkOrderRequest).not.toHaveBeenCalled()
  })

  it('palabra correcta (minúsculas, con espacios) borra la orden y por defecto también sus documentos', async () => {
    forceDeleteWorkOrderRequest.mockResolvedValue({})
    const { user, confirmation, onDeleted, submit } = setup()
    await user.type(confirmation, ' borrar ')
    await submit()
    await waitFor(() => expect(forceDeleteWorkOrderRequest).toHaveBeenCalledWith('w1', true))
    await waitFor(() => expect(onDeleted).toHaveBeenCalled())
  })

  it('«Conservar los documentos» manda deleteDocuments = false', async () => {
    forceDeleteWorkOrderRequest.mockResolvedValue({})
    const { user, confirmation, submit } = setup()
    await user.click(screen.getByRole('radio', { name: /Conservar los documentos/ }))
    await user.type(confirmation, DANGER_CONFIRMATION_WORD)
    await submit()
    await waitFor(() => expect(forceDeleteWorkOrderRequest).toHaveBeenCalledWith('w1', false))
  })

  it('un error del servidor va al aviso del diálogo, no a un campo, y no cierra', async () => {
    forceDeleteWorkOrderRequest.mockImplementation(async () => {
      throw badRequest([{ field: 'confirmation', message: 'No se puede borrar' }])
    })
    const { user, confirmation, onDeleted, submit } = setup()
    await user.type(confirmation, DANGER_CONFIRMATION_WORD)
    await submit()
    expect(await screen.findByRole('alert')).toHaveTextContent('No se puede borrar')
    expect(confirmation).not.toHaveAttribute('aria-invalid', 'true')
    expect(onDeleted).not.toHaveBeenCalled()
  })
})
