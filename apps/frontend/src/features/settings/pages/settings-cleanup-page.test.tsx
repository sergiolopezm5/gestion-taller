// @vitest-environment jsdom
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DANGER_CONFIRMATION_WORD } from '@/features/maintenance/model/types'
import { SettingsCleanupPage } from '@/features/settings/pages/settings-cleanup-page'
import { badRequest, renderApp } from '@/test/render-app'

const getMaintenanceSummaryRequest = vi.fn()
const purgeDataRequest = vi.fn()
vi.mock('@/features/maintenance/api/maintenance-api', () => ({
  getMaintenanceSummaryRequest: () => getMaintenanceSummaryRequest(),
  purgeDataRequest: (...args: unknown[]) => purgeDataRequest(...args),
}))

const SUMMARY = {
  appointments: 3,
  workOrders: 5,
  invoicedWorkOrders: 1,
  documents: {
    purchaseRequests: 1,
    purchaseOrders: 2,
    goodsReceipts: 0,
    supplierInvoices: 0,
    supplierReturns: 0,
    supplierRectificationInvoices: 0,
  },
  kept: { customers: 10, vehicles: 12 },
}

async function setup() {
  getMaintenanceSummaryRequest.mockResolvedValue(SUMMARY)
  const user = userEvent.setup()
  renderApp(<SettingsCleanupPage />)
  await screen.findByText('Qué borrar')
  return {
    user,
    appointments: screen.getByRole('checkbox', { name: /Citas/ }),
    confirmation: screen.getByLabelText(`Escribe ${DANGER_CONFIRMATION_WORD} para confirmar`),
    submit: () => user.click(screen.getByRole('button', { name: 'Borrar definitivamente' })),
  }
}

beforeEach(() => {
  getMaintenanceSummaryRequest.mockReset()
  purgeDataRequest.mockReset()
})

describe('SettingsCleanupPage (T-0061)', () => {
  it('sin categoría elegida, el botón de borrar está desactivado', async () => {
    const { user, appointments } = await setup()
    const button = screen.getByRole('button', { name: 'Borrar definitivamente' })
    expect(button).toBeDisabled()
    await user.click(appointments)
    expect(button).toBeEnabled()
  })

  it('palabra de confirmación mal: error al salir del campo, foco al enviar y no se borra nada', async () => {
    const { user, appointments, confirmation, submit } = await setup()
    await user.click(appointments)
    await user.type(confirmation, 'bor')
    await user.tab()
    await waitFor(() => expect(confirmation).toHaveAttribute('aria-invalid', 'true'))
    expect(screen.getAllByText(`Escribe ${DANGER_CONFIRMATION_WORD} para confirmar`)).toHaveLength(2)
    await submit()
    await waitFor(() => expect(confirmation).toHaveFocus())
    expect(purgeDataRequest).not.toHaveBeenCalled()
  })

  it('la confirmación no deja escribir más de 20 caracteres', async () => {
    const { user, confirmation } = await setup()
    expect(confirmation).toHaveAttribute('maxLength', '20')
    await user.click(confirmation)
    await user.paste('x'.repeat(40))
    expect((confirmation as HTMLInputElement).value).toHaveLength(20)
  })

  it('con la palabra correcta (en minúsculas y con espacios) se envía la petición con la confirmación recortada', async () => {
    purgeDataRequest.mockResolvedValue({ appointments: 3, workOrders: 0, documents: 0, stockMovementsReverted: 0 })
    const { user, appointments, confirmation, submit } = await setup()
    await user.click(appointments)
    await user.type(confirmation, ` ${DANGER_CONFIRMATION_WORD.toLowerCase()} `)
    await submit()
    await waitFor(() => expect(purgeDataRequest).toHaveBeenCalledTimes(1))
    expect(purgeDataRequest.mock.calls[0][0]).toMatchObject({
      appointments: true,
      workOrders: false,
      documents: false,
      revertStock: false,
      confirmation: DANGER_CONFIRMATION_WORD.toLowerCase(),
    })
    expect(await screen.findByText('Limpieza hecha')).toBeInTheDocument()
  })

  it('un 400 con errors[{field:"confirmation"}] acaba bajo el campo de confirmación, sin banner', async () => {
    purgeDataRequest.mockRejectedValue(badRequest([{ field: 'confirmation', message: 'Confirmación incorrecta' }]))
    const { user, appointments, confirmation, submit } = await setup()
    await user.click(appointments)
    await user.type(confirmation, DANGER_CONFIRMATION_WORD)
    await submit()
    expect(await screen.findByText('Confirmación incorrecta')).toBeInTheDocument()
    expect(confirmation).toHaveAttribute('aria-invalid', 'true')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('un campo desconocido del servidor va al banner', async () => {
    purgeDataRequest.mockRejectedValue(badRequest([{ field: 'otro', message: 'Algo falló' }]))
    const { user, appointments, confirmation, submit } = await setup()
    await user.click(appointments)
    await user.type(confirmation, DANGER_CONFIRMATION_WORD)
    await submit()
    expect(await screen.findByRole('alert')).toHaveTextContent('Algo falló')
  })
})
