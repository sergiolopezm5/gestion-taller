// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { WorkOrderDetail } from '@/features/workOrders/model/types'
import { ApiError } from '@/shared/api/http-client'
import { AppAlertProvider } from '@/shared/ui/app-alert-provider'
import { WorkOrderTitleEditor } from './work-order-title-editor'

const mutateAsync = vi.fn()
vi.mock('@/features/workOrders/hooks/use-work-order-lifecycle', () => ({
  useUpdateWorkOrderPlanningInfo: () => ({ mutateAsync: (...args: unknown[]) => mutateAsync(...args), isPending: false }),
}))

const order = { id: 'wo1', title: 'Embrague', vehicle: null, vehiclePlateText: '1234ABC' } as unknown as WorkOrderDetail

function badRequest(errors: Array<{ field: string; message: string }>) {
  return new ApiError(errors[0].message, 400, { statusCode: 400, errors })
}

async function setup() {
  const user = userEvent.setup()
  render(
    <AppAlertProvider>
      <WorkOrderTitleEditor order={order} />
    </AppAlertProvider>,
  )
  await user.click(screen.getByRole('button', { name: /Editar título/ }))
  return { user, input: () => screen.getByLabelText('Título de la orden') }
}

beforeEach(() => {
  mutateAsync.mockReset()
  mutateAsync.mockResolvedValue({})
})

describe('WorkOrderTitleEditor (T-0059)', () => {
  it('maxLength 120: no deja escribir de más', async () => {
    const { user, input } = await setup()
    expect(input()).toHaveAttribute('maxLength', '120')
    await user.clear(input())
    await user.paste('t'.repeat(150))
    expect((input() as HTMLInputElement).value).toHaveLength(120)
  })

  it('Enter guarda el título recortado', async () => {
    const { user, input } = await setup()
    await user.clear(input())
    await user.type(input(), '  Cambio de aceite {Enter}')
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ id: 'wo1', payload: { title: 'Cambio de aceite' } }))
  })

  it('vaciarlo guarda null (se vuelve a ver la matrícula)', async () => {
    const { user, input } = await setup()
    await user.clear(input())
    await user.keyboard('{Enter}')
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ id: 'wo1', payload: { title: null } }))
  })

  it('Esc cancela aunque el navegador dispare el blur al quitar el campo', async () => {
    const { user, input } = await setup()
    await user.clear(input())
    await user.type(input(), 'Otro título')
    const el = input()
    act(() => {
      fireEvent.keyDown(el, { key: 'Escape' })
      fireEvent.blur(el)
    })
    await waitFor(() => expect(screen.getByRole('button', { name: /Editar título/ })).toBeInTheDocument())
    expect(mutateAsync).not.toHaveBeenCalled()
  })

  it('sin cambios no llama al servidor', async () => {
    const { user } = await setup()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(screen.getByRole('button', { name: /Editar título/ })).toBeInTheDocument())
    expect(mutateAsync).not.toHaveBeenCalled()
  })

  it('un 400 con errors[{field:"title"}] vuelve al campo con su error y foco', async () => {
    mutateAsync.mockRejectedValue(badRequest([{ field: 'title', message: 'Título no válido' }]))
    const { user, input } = await setup()
    await user.clear(input())
    await user.type(input(), 'Nuevo{Enter}')
    expect(await screen.findByText('Título no válido')).toBeInTheDocument()
    expect(input()).toHaveAttribute('aria-invalid', 'true')
    await waitFor(() => expect(input()).toHaveFocus())
  })

  it('un error sin campo (500) sale en un aviso', async () => {
    mutateAsync.mockRejectedValue(new ApiError('Error interno', 500))
    const { user, input } = await setup()
    await user.clear(input())
    await user.type(input(), 'Nuevo{Enter}')
    expect(await screen.findByText('No se pudo cambiar el título')).toBeInTheDocument()
    expect(screen.getByText('Error interno')).toBeInTheDocument()
  })
})
